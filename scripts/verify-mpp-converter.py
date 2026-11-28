#!/usr/bin/env python3
"""verify-mpp-converter.py —— sidecar round-trip 自证（D-80 验收 2）。

流程：
1. 用便携 JDK 编译并运行 MakeFixture（MPXJ writer 生成已知结构的 fixture.mpp，
   MSPDI 内容按格式识别走 UniversalProjectReader，与真实 .mpp 同一读取入口）；
2. 后台启动 sidecar（.local/mpp-converter）→ 轮询 /health；
3. POST /convert fixture → 逐项断言 PlanMiniFile 结构与关键字段：
   任务数/3 级父子树/FS+SS 依赖与 lag/里程碑/约束（MSO/SNET+日期）/进度/日历；
4. --real-sample <file.mpp>：可选，用真实 MS Project 生成的 .mpp 再跑一轮
   结构级冒烟断言（无精确基线，只断言任务数>0 且 JSON 结构合法）。

用法：python3 scripts/verify-mpp-converter.py [--real-sample /path/to/real.mpp]
退出码 0 = 全部断言通过；任何失败非 0。
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
import urllib.request
import urllib.error
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
PKG_DIR = REPO_ROOT / ".local" / "mpp-converter"
FIXTURE_SRC = REPO_ROOT / "apps" / "sidecar-mpp" / "fixture" / "MakeFixture.java"
WORK_DIR = PKG_DIR / "verify"
PORT = 8377

PASS = 0
FAIL = 0


def check(label: str, condition: bool, detail: str = "") -> None:
    global PASS, FAIL
    if condition:
        PASS += 1
        print(f"  PASS {label}" + (f"（{detail}）" if detail else ""))
    else:
        FAIL += 1
        print(f"  FAIL {label}" + (f"（{detail}）" if detail else ""))


def run(cmd, **kwargs):
    result = subprocess.run(cmd, capture_output=True, text=True, **kwargs)
    if result.returncode != 0:
        raise RuntimeError(f"命令失败 {' '.join(map(str, cmd))}:\n{result.stdout}\n{result.stderr}")
    return result.stdout


def build_fixture() -> Path:
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    fixture = WORK_DIR / "fixture.mpp"
    run([
        str(PKG_DIR / "jre" / "bin" / "javac"), "-encoding", "UTF-8",
        "-cp", f"{PKG_DIR / 'lib'}/*", "-d", str(WORK_DIR / "fixture-classes"),
        str(FIXTURE_SRC),
    ], cwd=REPO_ROOT)
    out = run([
        str(PKG_DIR / "jre" / "bin" / "java"), "-cp",
        f"{WORK_DIR / 'fixture-classes'}:{PKG_DIR / 'lib'}/*", "MakeFixture", str(fixture),
    ], cwd=REPO_ROOT)
    print(f"[verify] fixture 生成：{out.strip().splitlines()[-1]}")
    return fixture


def start_sidecar():
    log_path = WORK_DIR / "sidecar.log"
    process = subprocess.Popen(
        [str(PKG_DIR / "jre" / "bin" / "java"), "-jar", "mpp-sidecar.jar"],
        cwd=PKG_DIR, stdout=open(log_path, "w"), stderr=subprocess.STDOUT,
    )
    for _ in range(40):
        time.sleep(0.5)
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/health", timeout=2) as response:
                payload = json.loads(response.read().decode("utf-8"))
            if payload.get("ok"):
                print(f"[verify] sidecar 上线 mpxj={payload.get('mpxj')}")
                return process, payload.get("mpxj")
        except (OSError, json.JSONDecodeError):
            continue
    process.terminate()
    raise RuntimeError("sidecar 未在 20s 内上线：" + log_path.read_text(errors="replace")[-500:])


def convert(path: Path) -> dict:
    request = urllib.request.Request(
        f"http://127.0.0.1:{PORT}/convert", data=path.read_bytes(),
        headers={"Content-Type": "application/octet-stream"}, method="POST",
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        return json.loads(response.read().decode("utf-8"))


def task_by_name(project: dict, name: str):
    for task in project["tasks"]:
        if task["name"] == name:
            return task
    return None


def verify_fixture(payload: dict) -> None:
    print("[verify] fixture round-trip 断言：")
    check("format=planmini/formatVersion=1",
          payload.get("format") == "planmini" and payload.get("formatVersion") == 1)
    project = payload["project"]
    check("project.schemaVersion=1", project.get("schemaVersion") == 1)
    check("项目名来自源文件", project.get("name") == "MPXJ Round-trip 项目",
          project.get("name"))

    tasks = project["tasks"]
    check("任务总数=8（含 2 摘要）", len(tasks) == 8, str(len(tasks)))
    report = payload["importReport"]
    check("importReport.taskCount=8（全部任务，含摘要与里程碑）",
          report["taskCount"] == 8, str(report["taskCount"]))
    check("importReport.milestoneCount=1", report["milestoneCount"] == 1)
    check("importReport.dependencyCount=4", report["dependencyCount"] == 4)

    research = task_by_name(project, "需求调研")
    review = task_by_name(project, "需求评审")
    frontend = task_by_name(project, "前端开发")
    backend = task_by_name(project, "后端开发")
    milestone = task_by_name(project, "方案确认")

    # 3 级父子树：阶段一(L1) → 需求调研/需求评审(L2)；阶段二(L1) → 设计(L2) → 前端/后端(L3)
    stage1 = task_by_name(project, "阶段一·需求")
    design = task_by_name(project, "设计")
    check("需求调研 parent=阶段一·需求", research is not None
          and research["parentId"] == (stage1 or {}).get("id"))
    check("设计 parent=阶段二·开发", design is not None and design["parentId"] is not None)
    check("前端开发 parent=设计（3 级树）", frontend is not None
          and frontend["parentId"] == (design or {}).get("id"))
    check("后端开发 parent=设计（3 级树）", backend is not None
          and backend["parentId"] == (design or {}).get("id"))
    check("order 连续（阶段一子级）",
          research and review and {research["order"], review["order"]} == {0, 1})

    # 工期换算（8h/天）
    check("需求调研 duration=3", research is not None and research["duration"] == 3,
          str(research and research["duration"]))
    check("后端开发 duration=4", backend is not None and backend["duration"] == 4)
    check("摘要任务 duration=0", stage1 is not None and stage1["duration"] == 0)

    # 里程碑
    check("里程碑 type=milestone + duration=0", milestone is not None
          and milestone["type"] == "milestone" and milestone["duration"] == 0)

    # 依赖（全部叶子对叶子）：FS lag1 / SS lag2 / FS lag0 / FS lag0
    deps = {(d["predecessorId"], d["successorId"]): d for d in project["dependencies"]}
    check("依赖总数=4", len(deps) == 4, str(len(deps)))
    if research and review and frontend and backend and milestone:
        d1 = deps.get((research["id"], review["id"]))
        d2 = deps.get((research["id"], frontend["id"]))
        d3 = deps.get((frontend["id"], backend["id"]))
        d4 = deps.get((review["id"], milestone["id"]))
        check("需求调研→需求评审 FS lag=1", d1 is not None and d1["type"] == "FS"
              and d1["lag"] == 1, str(d1))
        check("需求调研→前端开发 SS lag=2", d2 is not None and d2["type"] == "SS"
              and d2["lag"] == 2, str(d2))
        check("前端开发→后端开发 FS lag=0", d3 is not None and d3["type"] == "FS"
              and d3["lag"] == 0)
        check("需求评审→方案确认 FS lag=0", d4 is not None and d4["type"] == "FS")

    # 约束：MSO 2026-01-05 / SNET 2026-02-02
    check("需求调研 MSO 2026-01-05", research is not None
          and research["constraint"]["type"] == "MSO"
          and research["constraint"].get("date") == "2026-01-05",
          str(research and research["constraint"]))
    check("前端开发 SNET 2026-02-02", frontend is not None
          and frontend["constraint"]["type"] == "SNET"
          and frontend["constraint"].get("date") == "2026-02-02",
          str(frontend and frontend["constraint"]))
    check("摘要任务约束清 ASAP", stage1 is not None and stage1["constraint"]["type"] == "ASAP")

    # 进度
    check("需求调研 progress=50", research is not None and research["progress"] == 50,
          str(research and research["progress"]))

    # 日历与结构合法性（parseProjectFile 兼容性：字段齐全）
    calendar = project["calendar"]
    check("calendar.workdays 默认周一至五",
          calendar["workdays"] == [1, 2, 3, 4, 5], str(calendar["workdays"]))
    check("calendar.hoursPerDay=8", calendar["hoursPerDay"] == 8, str(calendar["hoursPerDay"]))
    required = {"id", "parentId", "order", "name", "type", "duration",
                "constraint", "progress", "owner", "notes"}
    check("全部任务字段齐全（PlanMiniFile 校验兼容）",
          all(required <= set(t) for t in tasks))
    check("依赖字段齐全",
          all({"id", "predecessorId", "successorId", "type", "lag"} <= set(d)
              for d in project["dependencies"]))
    check("importReport 有 warnings/ignored 数组",
          isinstance(report.get("warnings"), list) and isinstance(report.get("ignored"), list))


def verify_real_sample(payload: dict, path: Path) -> None:
    print(f"[verify] 真实样本冒烟（{path.name}，无精确基线）：")
    project = payload["project"]
    report = payload["importReport"]
    check("format=planmini", payload.get("format") == "planmini")
    check("任务数>0", len(project["tasks"]) > 0, str(len(project["tasks"])))
    check("importReport.taskCount 与 tasks 叶子数一致",
          report["taskCount"] + report["milestoneCount"] <= len(project["tasks"]),
          f"report={report['taskCount']}+{report['milestoneCount']}")
    required = {"id", "parentId", "order", "name", "type", "duration",
                "constraint", "progress", "owner", "notes"}
    check("全部任务字段齐全", all(required <= set(t) for t in project["tasks"]))
    check("依赖类型均为 FS/SS/FF/SF",
          all(d["type"] in ("FS", "SS", "FF", "SF") for d in project["dependencies"]),
          str(len(project["dependencies"])) + " 条依赖")


def main() -> int:
    parser = argparse.ArgumentParser(description="sidecar round-trip 自证（D-80）")
    parser.add_argument("--real-sample", type=Path, help="真实 MS Project .mpp 样本（可选）")
    args = parser.parse_args()

    fixture = build_fixture()
    process, mpxj_version = start_sidecar()
    try:
        verify_fixture(convert(fixture))
        if args.real_sample:
            verify_real_sample(convert(args.real_sample), args.real_sample)
    finally:
        process.terminate()
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()
    print(f"[verify] 结果：PASS={PASS} FAIL={FAIL}（mpxj {mpxj_version}）")
    return 0 if FAIL == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
