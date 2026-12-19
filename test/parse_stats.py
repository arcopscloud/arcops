#!/usr/bin/env python3
import sys
import re

def parse_bytes(val_str):
    val_str = val_str.strip()
    match = re.match(r"^([\d\.]+)\s*([a-zA-Z]+)$", val_str)
    if not match:
        return 0.0
    num = float(match.group(1))
    unit = match.group(2).lower()
    if unit in ("b", "bytes"):
        return num / (1024 * 1024)
    elif unit in ("kib", "kb"):
        return num / 1024
    elif unit in ("mib", "mb"):
        return num
    elif unit in ("gib", "gb"):
        return num * 1024
    return num

def main():
    if len(sys.argv) < 2:
        print("Usage: parse_stats.py <resource_samples.csv>")
        sys.exit(1)

    csv_path = sys.argv[1]
    data = {}
    ts_cpu_map = {}
    ts_mem_map = {}

    try:
        with open(csv_path, "r") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("timestamp"):
                    continue
                parts = line.split(",")
                if len(parts) < 4:
                    continue
                ts = parts[0].strip()
                name = parts[1].strip()
                cpu_str = parts[2].strip().rstrip("%")
                mem_str = parts[3].strip()

                try:
                    cpu = float(cpu_str)
                except ValueError:
                    cpu = 0.0

                used_mib = 0.0
                limit_mib = 0.0
                if "/" in mem_str:
                    used_str, limit_str = mem_str.split("/", 1)
                    used_mib = parse_bytes(used_str)
                    limit_mib = parse_bytes(limit_str)

                if name not in data:
                    data[name] = {
                        "cpus": [],
                        "mems": [],
                        "limit": limit_mib
                    }
                data[name]["cpus"].append(cpu)
                data[name]["mems"].append(used_mib)
                if limit_mib > data[name]["limit"]:
                    data[name]["limit"] = limit_mib

                valid_stack_names = {
                    "arcops-test-gateway", "arcops-test-dbmux", "arcops-test-arcauth",
                    "arcops-test-frontedge", "arcops-test-buckstream",
                    "arcops-test-postgres", "arcops-test-redis", "arcops-test-mongo"
                }

                # Timeline aggregation for true concurrent peak (only ArcOps stack, exclude k6 test runner)
                if name in valid_stack_names:
                    ts_cpu_map.setdefault(ts, 0.0)
                    ts_cpu_map[ts] += cpu
                    ts_mem_map.setdefault(ts, 0.0)
                    ts_mem_map[ts] += used_mib

    except Exception as e:
        print(f"Error reading {csv_path}: {e}")
        sys.exit(1)

    if not data:
        print("No resource samples collected.")
        return

    core_names = ["arcops-test-gateway", "arcops-test-dbmux", "arcops-test-arcauth", "arcops-test-frontedge", "arcops-test-buckstream"]
    infra_names = ["arcops-test-postgres", "arcops-test-redis", "arcops-test-mongo"]

    print("\n" + "=" * 86)
    print("  ArcOps 1.0 — Real-Time Resource Profile & True Hardware Consumption")
    print("=" * 86)
    print(f"{'Service Container':<24} | {'Peak CPU':<10} | {'Avg CPU':<10} | {'Peak RAM':<12} | {'Container Limit':<15}")
    print("-" * 86)

    core_peak_mem_sum = 0.0
    core_avg_cpu_sum = 0.0
    for name in core_names:
        if name in data:
            c = data[name]["cpus"]
            m = data[name]["mems"]
            peak_cpu = max(c) if c else 0.0
            avg_cpu = sum(c) / len(c) if c else 0.0
            peak_mem = max(m) if m else 0.0
            limit = data[name]["limit"]
            core_peak_mem_sum += peak_mem
            core_avg_cpu_sum += avg_cpu
            print(f"{name:<24} | {peak_cpu:>8.1f}% | {avg_cpu:>8.1f}% | {peak_mem:>9.2f} MiB | {limit:>11.1f} MiB")

    print("-" * 86)
    print(f"{'>> ArcOps Microservices Combined':<24} | {'-':<10} | {core_avg_cpu_sum:>7.1f}% avg | {core_peak_mem_sum:>9.2f} MiB RAM")
    print("-" * 86)

    infra_peak_mem_sum = 0.0
    infra_avg_cpu_sum = 0.0
    for name in infra_names:
        if name in data:
            c = data[name]["cpus"]
            m = data[name]["mems"]
            peak_cpu = max(c) if c else 0.0
            avg_cpu = sum(c) / len(c) if c else 0.0
            peak_mem = max(m) if m else 0.0
            limit = data[name]["limit"]
            infra_peak_mem_sum += peak_mem
            infra_avg_cpu_sum += avg_cpu
            print(f"{name:<24} | {peak_cpu:>8.1f}% | {avg_cpu:>8.1f}% | {peak_mem:>9.2f} MiB | {limit:>11.1f} MiB")

    # True concurrent calculations across timeline
    true_peak_cpu = max(ts_cpu_map.values()) if ts_cpu_map else 0.0
    true_avg_cpu = (sum(ts_cpu_map.values()) / len(ts_cpu_map)) if ts_cpu_map else 0.0
    true_peak_mem = max(ts_mem_map.values()) if ts_mem_map else (core_peak_mem_sum + infra_peak_mem_sum)

    print("=" * 86)
    print(f"{'>> TRUE FULL-STACK CONCURRENT PEAK CPU':<44} | {true_peak_cpu:>7.1f}%  (= {true_peak_cpu/100:.2f} Cores / vCPUs)")
    print(f"{'>> TRUE FULL-STACK CONCURRENT AVG CPU':<44}  | {true_avg_cpu:>7.1f}%  (= {true_avg_cpu/100:.2f} Cores Sustained)")
    print(f"{'>> TOTAL FULL-STACK CONCURRENT PEAK RAM':<44} | {true_peak_mem:>9.2f} MiB")
    print("=" * 86)
    print(f"  * 2 OCPU (Ampere A1 / 2 Cores) Capacity Utilized: {min(100.0, (true_avg_cpu / 200.0) * 100):.1f}% Avg  /  {(true_peak_cpu / 200.0) * 100:.1f}% Peak")
    print(f"  * 4 vCPU (Standard Cloud) Capacity Utilized:       {min(100.0, (true_avg_cpu / 400.0) * 100):.1f}% Avg  /  {(true_peak_cpu / 400.0) * 100:.1f}% Peak")
    print("=" * 86 + "\n")

if __name__ == "__main__":
    main()
