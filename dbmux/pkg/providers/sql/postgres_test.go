package sql

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"connectrpc.com/connect"
)

func TestLoadQueryLimits(t *testing.T) {
	t.Run("defaults to safe standalone limits", func(t *testing.T) {
		t.Setenv("DBMUX_STATEMENT_TIMEOUT_MS", "")
		t.Setenv("DBMUX_LOCK_TIMEOUT_MS", "")
		t.Setenv("DBMUX_MAX_ROWS", "")
		t.Setenv("DBMUX_QUEUE_CAPACITY", "")
		t.Setenv("DBMUX_QUEUE_WAIT_MS", "")

		lim := loadQueryLimits()
		if lim.stmtTimeout != 60*time.Second || lim.lockTimeoutMs != "15000" || lim.maxRows != 100000 {
			t.Fatalf("unexpected default query limits: %+v", lim)
		}
		if lim.queueCapacity != 500 || lim.queueWait != 1500*time.Millisecond {
			t.Fatalf("unexpected default queue limits: %+v", lim)
		}
	})

	t.Run("env overrides customize timeouts rows and queue", func(t *testing.T) {
		t.Setenv("DBMUX_STATEMENT_TIMEOUT_MS", "9000")
		t.Setenv("DBMUX_LOCK_TIMEOUT_MS", "2500")
		t.Setenv("DBMUX_MAX_ROWS", "7500")
		t.Setenv("DBMUX_QUEUE_CAPACITY", "250")
		t.Setenv("DBMUX_QUEUE_WAIT_MS", "800")

		lim := loadQueryLimits()
		if lim.stmtTimeout != 9*time.Second || lim.stmtTimeoutMs != "9000" || lim.lockTimeoutMs != "2500" || lim.maxRows != 7500 || lim.queueCapacity != 250 || lim.queueWait != 800*time.Millisecond {
			t.Fatalf("unexpected override limits: %+v", lim)
		}

		t.Setenv("DBMUX_MAX_ROWS", "0")
		if limUnlimited := loadQueryLimits(); limUnlimited.maxRows != 0 {
			t.Fatalf("expected DBMUX_MAX_ROWS=0 to allow unlimited rows, got %d", limUnlimited.maxRows)
		}
	})
}

func TestAcquireQuerySlot_BufferingAndOverflow(t *testing.T) {
	lim := queryLimits{
		queueCapacity: 1,
		queueWait:     60 * time.Millisecond,
	}
	p := &PostgresProvider{
		limits:   lim,
		queueSem: make(chan struct{}, 1),
	}

	release1, err := p.acquireQuerySlot(context.Background(), lim)
	if err != nil {
		t.Fatalf("expected first slot to succeed, got %v", err)
	}

	if _, err := p.acquireQuerySlot(context.Background(), lim); connect.CodeOf(err) != connect.CodeResourceExhausted {
		t.Fatalf("expected CodeResourceExhausted when queue buffer stays full, got %v", err)
	}

	go func() {
		time.Sleep(20 * time.Millisecond)
		release1()
	}()

	release2, err := p.acquireQuerySlot(context.Background(), lim)
	if err != nil {
		t.Fatalf("expected buffered waiter to acquire freed slot cleanly, got %v", err)
	}
	release2()
}

func TestQueryTimeoutAndErrorWrap(t *testing.T) {
	lim := queryLimits{
		stmtTimeout: 60 * time.Second,
	}

	ctx, cancel := withQueryTimeout(context.Background(), lim)
	defer cancel()
	if _, ok := ctx.Deadline(); !ok {
		t.Fatalf("expected deadline on query context")
	}

	for _, rawErr := range []error{
		context.DeadlineExceeded,
		fmt.Errorf("ERROR: canceling statement due to statement timeout (SQLSTATE 57014)"),
		fmt.Errorf("ERROR: canceling statement due to lock timeout (SQLSTATE 55P03)"),
	} {
		if code := connect.CodeOf(wrapQueryTimeoutErr("postgres query failed", rawErr, lim)); code != connect.CodeDeadlineExceeded {
			t.Errorf("expected CodeDeadlineExceeded for %v, got %v", rawErr, code)
		}
	}

	if code := connect.CodeOf(wrapQueryTimeoutErr("postgres query failed", errors.New("syntax error"), lim)); code == connect.CodeDeadlineExceeded {
		t.Errorf("unexpected CodeDeadlineExceeded for non-timeout error")
	}
}
