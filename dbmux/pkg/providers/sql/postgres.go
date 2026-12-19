package sql

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"

	"connectrpc.com/connect"
	dbmuxv1 "dbmux/gen/dbmux/v1"
	"dbmux/pkg/auth"
	"dbmux/pkg/providers"

	_ "github.com/jackc/pgx/v5/stdlib"
)

type queryLimits struct {
	stmtTimeout   time.Duration
	stmtTimeoutMs string
	lockTimeoutMs string
	maxRows       int64
	queueCapacity int
	queueWait     time.Duration
}

func parseEnvInt(key string, fallback int) int {
	valStr := strings.TrimSpace(os.Getenv(key))
	if valStr == "" {
		return fallback
	}
	if v, err := strconv.Atoi(valStr); err == nil {
		return v
	}
	return fallback
}

// loadQueryLimits loads configurable PostgreSQL timeouts, row caps, and burst queue limits.
// Defaults: 60s statement timeout, 15s lock timeout, 100k row limit, and 500-slot concurrency queue buffer.
func loadQueryLimits() queryLimits {
	limits := queryLimits{
		stmtTimeout:   60 * time.Second,
		stmtTimeoutMs: "60000",
		lockTimeoutMs: "15000",
		maxRows:       100000,
		queueCapacity: 500,
		queueWait:     1500 * time.Millisecond,
	}

	if stmtMs := parseEnvInt("DBMUX_STATEMENT_TIMEOUT_MS", 0); stmtMs > 0 {
		limits.stmtTimeout = time.Duration(stmtMs) * time.Millisecond
		limits.stmtTimeoutMs = strconv.Itoa(stmtMs)
	}
	if lockMs := parseEnvInt("DBMUX_LOCK_TIMEOUT_MS", 0); lockMs > 0 {
		limits.lockTimeoutMs = strconv.Itoa(lockMs)
	}
	if maxRows := parseEnvInt("DBMUX_MAX_ROWS", -1); maxRows >= 0 {
		limits.maxRows = int64(maxRows)
	}
	if qCap := parseEnvInt("DBMUX_QUEUE_CAPACITY", -1); qCap >= 0 {
		limits.queueCapacity = qCap
	}
	if qWaitMs := parseEnvInt("DBMUX_QUEUE_WAIT_MS", 0); qWaitMs > 0 {
		limits.queueWait = time.Duration(qWaitMs) * time.Millisecond
	}

	return limits
}

// PostgresProvider manages a connection pool to a PostgreSQL / Neon / Supabase database.
type PostgresProvider struct {
	id       string
	db       *sql.DB
	limits   queryLimits
	queueSem chan struct{}
}

var _ providers.SQLProvider = (*PostgresProvider)(nil)

// NewPostgresProvider initializes a PostgreSQL connection pool with pgx/v5.
func NewPostgresProvider(id, dsn string) (*PostgresProvider, error) {
	db, err := sql.Open("pgx", dsn)
	if err != nil {
		return nil, fmt.Errorf("failed to open postgres connection: %w", err)
	}

	maxConns := parseEnvInt("DBMUX_PG_MAX_CONNS", 100)
	if maxConns <= 0 {
		maxConns = 100
	}
	idleConns := maxConns / 4
	if idleConns < 25 {
		idleConns = 25
	}
	db.SetMaxOpenConns(maxConns)
	db.SetMaxIdleConns(idleConns)
	db.SetConnMaxIdleTime(2 * time.Minute)
	db.SetConnMaxLifetime(15 * time.Minute)

	limits := loadQueryLimits()
	var queueSem chan struct{}
	if limits.queueCapacity > 0 {
		queueSem = make(chan struct{}, limits.queueCapacity)
	}

	return &PostgresProvider{
		id:       id,
		db:       db,
		limits:   limits,
		queueSem: queueSem,
	}, nil
}

func (p *PostgresProvider) effectiveLimits() queryLimits {
	if p != nil && p.limits.stmtTimeout > 0 {
		return p.limits
	}
	return loadQueryLimits()
}

// acquireQuerySlot buffers burst SQL concurrency up to queueWait so heavy bursts don't exhaust memory.
func (p *PostgresProvider) acquireQuerySlot(ctx context.Context, limits queryLimits) (func(), error) {
	if p == nil || p.queueSem == nil {
		return func() {}, nil
	}

	select {
	case p.queueSem <- struct{}{}:
		return func() { <-p.queueSem }, nil
	default:
	}

	waitDur := limits.queueWait
	if waitDur <= 0 {
		waitDur = 1500 * time.Millisecond
	}
	timer := time.NewTimer(waitDur)
	defer timer.Stop()

	select {
	case p.queueSem <- struct{}{}:
		return func() { <-p.queueSem }, nil
	case <-ctx.Done():
		return nil, connect.NewError(connect.CodeDeadlineExceeded, fmt.Errorf("database query timed out waiting in queue buffer: %w", ctx.Err()))
	case <-timer.C:
		return nil, connect.NewError(connect.CodeResourceExhausted, fmt.Errorf(
			"database query queue buffer full (%d active/queued). Retry shortly",
			cap(p.queueSem),
		))
	}
}

func withQueryTimeout(ctx context.Context, limits queryLimits) (context.Context, context.CancelFunc) {
	if limits.stmtTimeout <= 0 {
		return ctx, func() {}
	}
	return context.WithTimeout(ctx, limits.stmtTimeout)
}

func wrapQueryTimeoutErr(prefix string, err error, limits queryLimits) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, context.DeadlineExceeded) ||
		strings.Contains(err.Error(), "statement timeout") ||
		strings.Contains(err.Error(), "lock timeout") ||
		strings.Contains(err.Error(), "57014") ||
		strings.Contains(err.Error(), "55P03") {
		return connect.NewError(connect.CodeDeadlineExceeded, fmt.Errorf(
			"%s: query exceeded timeout (%s). Optimize your query or add indexes/LIMIT",
			prefix, limits.stmtTimeout,
		))
	}
	return fmt.Errorf("%s: %w", prefix, err)
}

func scanSQLRows(rows *sql.Rows, limits queryLimits) ([]string, []*dbmuxv1.SQLRow, int64, error) {
	cols, err := rows.Columns()
	if err != nil {
		return nil, nil, 0, fmt.Errorf("failed to get result columns: %w", err)
	}

	var resultRows []*dbmuxv1.SQLRow
	var rowCount int64

	for rows.Next() {
		if limits.maxRows > 0 && rowCount >= limits.maxRows {
			return nil, nil, 0, connect.NewError(connect.CodeResourceExhausted, fmt.Errorf(
				"query exceeded row limit (%d rows). Add a LIMIT clause",
				limits.maxRows,
			))
		}

		values := make([]any, len(cols))
		scanArgs := make([]any, len(cols))
		for i := range values {
			scanArgs[i] = &values[i]
		}

		if err := rows.Scan(scanArgs...); err != nil {
			return nil, nil, 0, fmt.Errorf("failed to scan postgres row: %w", err)
		}

		rowMap := make(map[string]string)
		for i, colName := range cols {
			val := values[i]
			if val == nil {
				rowMap[colName] = ""
				continue
			}

			switch v := val.(type) {
			case []byte:
				rowMap[colName] = string(v)
			case time.Time:
				rowMap[colName] = v.Format(time.RFC3339)
			default:
				rowMap[colName] = fmt.Sprintf("%v", v)
			}
		}

		resultRows = append(resultRows, &dbmuxv1.SQLRow{Values: rowMap})
		rowCount++
	}

	if err := rows.Err(); err != nil {
		return nil, nil, 0, wrapQueryTimeoutErr("postgres rows iteration error", err, limits)
	}

	return cols, resultRows, rowCount, nil
}

func (p *PostgresProvider) ID() string {
	return p.id
}

func (p *PostgresProvider) Category() dbmuxv1.DBCategory {
	return dbmuxv1.DBCategory_DB_CATEGORY_POSTGRES
}

func sanitizeRLSRole(roleName string) string {
	if roleName == "" {
		return "authenticated"
	}
	for _, r := range roleName {
		if !((r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '_') {
			return "authenticated"
		}
	}
	return roleName
}

func applyRLSAndTimeouts(ctx context.Context, tx *sql.Tx, roleName, userID, tenantID string, limits queryLimits) {
	roleName = sanitizeRLSRole(roleName)
	_, _ = tx.ExecContext(ctx,
		`SELECT set_config('request.jwt.claim.role', $1, true),
		        set_config('request.jwt.claim.sub', $2, true),
		        set_config('request.jwt.claim.tenant_id', $3, true),
		        set_config('app.current_tenant_id', $3, true),
		        set_config('statement_timeout', $4, true),
		        set_config('lock_timeout', $5, true)`,
		roleName, userID, tenantID, limits.stmtTimeoutMs, limits.lockTimeoutMs,
	)
}

func (p *PostgresProvider) Query(ctx context.Context, query string, params []string) (*providers.SQLResult, error) {
	limits := p.effectiveLimits()
	releaseSlot, err := p.acquireQuerySlot(ctx, limits)
	if err != nil {
		return nil, err
	}
	defer releaseSlot()

	ctx, cancel := withQueryTimeout(ctx, limits)
	defer cancel()

	args := make([]any, len(params))
	for i, v := range params {
		args[i] = v
	}

	authCtx := auth.AuthFromContext(ctx)
	var rows *sql.Rows

	// If request is from frontend (non-admin) with an authenticated UserID, execute within an RLS transaction
	if authCtx != nil && !authCtx.IsAdmin && authCtx.UserID != "" {
		tx, errTx := p.db.BeginTx(ctx, nil)
		if errTx != nil {
			return nil, fmt.Errorf("failed to begin RLS transaction: %w", errTx)
		}
		defer tx.Rollback()

		// Set PostgreSQL RLS session variables and timeouts in a single SQL roundtrip
		applyRLSAndTimeouts(ctx, tx, authCtx.Role, authCtx.UserID, authCtx.TenantID, limits)

		rows, err = tx.QueryContext(ctx, query, args...)
		if err != nil {
			return nil, wrapQueryTimeoutErr("postgres rls query failed", err, limits)
		}
		defer rows.Close()

		cols, resultRows, rowCount, err := scanSQLRows(rows, limits)
		if err != nil {
			return nil, err
		}

		if err := tx.Commit(); err != nil {
			return nil, fmt.Errorf("failed to commit rls transaction: %w", err)
		}

		return &providers.SQLResult{
			Columns:      cols,
			Rows:         resultRows,
			RowsReturned: rowCount,
		}, nil
	}

	// Non-RLS (Admin/Backend) Direct Query Execution
	rows, err = p.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, wrapQueryTimeoutErr("postgres query failed", err, limits)
	}
	defer rows.Close()

	cols, resultRows, rowCount, err := scanSQLRows(rows, limits)
	if err != nil {
		return nil, err
	}

	return &providers.SQLResult{
		Columns:      cols,
		Rows:         resultRows,
		RowsReturned: rowCount,
	}, nil
}

func (p *PostgresProvider) Exec(ctx context.Context, query string, params []string) (*providers.SQLResult, error) {
	limits := p.effectiveLimits()
	releaseSlot, err := p.acquireQuerySlot(ctx, limits)
	if err != nil {
		return nil, err
	}
	defer releaseSlot()

	ctx, cancel := withQueryTimeout(ctx, limits)
	defer cancel()

	args := make([]any, len(params))
	for i, v := range params {
		args[i] = v
	}

	res, err := p.db.ExecContext(ctx, query, args...)
	if err != nil {
		return nil, wrapQueryTimeoutErr("postgres exec failed", err, limits)
	}

	rowsAffected, _ := res.RowsAffected()

	return &providers.SQLResult{
		RowsAffected: rowsAffected,
	}, nil
}

func (p *PostgresProvider) Close() error {
	if p.db != nil {
		return p.db.Close()
	}
	return nil
}
