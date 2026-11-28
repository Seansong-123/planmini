#!/usr/bin/env python3
"""fetch-mpp-converter.py —— 一条命令产出本地 .mpp 转换器包（D-80）。

产出 .local/mpp-converter/（gitignored）：
  jre/                 便携 JDK 17（Adoptium mac x64，含 javac/java，运行时只用 bin/java）
  lib/*.jar            mpxj 最新稳定版及全部传递依赖（Maven Central，排除 optional/test）
  classes/ + mpp-sidecar.jar   sidecar 编译产物（thin jar，Class-Path 指向 lib/）
  启动转换器.command    macOS 双击启动（前台运行，Ctrl+C/关窗口停止）
  启动转换器.bat        Windows 双击启动（需按 docs/MPP-CONVERTER.md 先放置 Windows JDK）
  mpxj.version          版本标记（/health 读取）

步骤幂等：jre 与 jar 已存在则跳过下载；classes/jar 每次重编译（快且确定）。
自检：后台启动 sidecar → 轮询 /health → 断言 ok 后停掉。

用法：python3 scripts/fetch-mpp-converter.py [--force] [--skip-selftest]
Windows 用户：见 docs/MPP-CONVERTER.md（便携 JDK windows zip + 本脚本拉 jar 的通用步骤）。
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
PKG_DIR = REPO_ROOT / ".local" / "mpp-converter"
SIDECAR_SRC = REPO_ROOT / "apps" / "sidecar-mpp" / "src" / "main" / "java"
MAVEN_BASE = "https://repo1.maven.org/maven2"
ADOPTIUM_API = (
    "https://api.adoptium.net/v3/assets/latest/17/hotspot"
    "?architecture=x64&image_type=jdk&os=mac&vendor=eclipse"
)
MPXJ_COORD = ("net.sf.mpxj", "mpxj")
NS = "{http://maven.apache.org/POM/4.0.0}"

# 由 ee4j/jaxb BOM 托管版本、POM 树上不带 version 的坐标（最小覆盖表，超出则报错人工确认）
VERSION_OVERRIDES = {
    ("com.sun.activation", "jakarta.activation"): "2.0.1",  # jaxb-runtime 3.0.x 链路
}


def log(message: str) -> None:
    print(f"[fetch-mpp-converter] {message}")


def http_get_bytes(url: str, timeout: int = 120) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "planmini-fetch/1.0"})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.read()
    except OSError as error:
        raise RuntimeError(f"下载失败 {url}：{error}") from error


# ---------- 第 1 步：便携 JDK ----------

def java_works(java_bin: Path) -> bool:
    if not java_bin.is_file():
        return False
    try:
        result = subprocess.run(
            [str(java_bin), "-version"], capture_output=True, text=True, timeout=60
        )
        return result.returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def install_jre(force: bool) -> None:
    jre_dir = PKG_DIR / "jre"
    java_bin = jre_dir / "bin" / "java"
    if not force and java_works(java_bin):
        log(f"1/5 便携 JDK 已存在，跳过下载（{java_bin}）")
        return
    if force and jre_dir.exists():
        shutil.rmtree(jre_dir)
    jre_dir.mkdir(parents=True, exist_ok=True)
    log("1/5 查询 Adoptium 最新 JDK 17（mac x64）…")
    assets = json.loads(http_get_bytes(ADOPTIUM_API).decode("utf-8"))
    link = None
    for asset in assets if isinstance(assets, list) else [assets]:
        binary = asset.get("binary") or {}
        package = binary.get("package") or {}
        if package.get("link"):
            link = package["link"]
            break
    if not link:
        raise RuntimeError("Adoptium API 未返回可用的 JDK 17 下载地址")
    log(f"1/5 下载 JDK：{link}")
    with tempfile.TemporaryDirectory(prefix="planmini-jdk-") as tmp:
        archive = Path(tmp) / "jdk.tar.gz"
        archive.write_bytes(http_get_bytes(link, timeout=600))
        log("1/5 解压 JDK …")
        with tarfile.open(archive, "r:gz") as tar:
            tar.extractall(tmp)  # noqa: S202 - 受信源 Adoptium HTTPS
        # Adoptium mac 包形如 jdk-17.0.x+y/Contents/Home/bin/java → 归一化到 jre/bin/java
        home = _find_contents_home(tmp)
        for item in home.iterdir():
            target = jre_dir / item.name
            if item.is_dir():
                shutil.move(str(item), str(target))
            else:
                shutil.copy2(item, target)
    for tool in (jre_dir / "bin").iterdir():
        tool.chmod(0o755)
    if not java_works(java_bin):
        raise RuntimeError("便携 JDK 安装后无法运行（java -version 失败）")
    log("1/5 便携 JDK 就绪")


def _find_contents_home(extract_root: str) -> Path:
    for candidate in Path(extract_root).rglob("Contents/Home"):
        if (candidate / "bin" / "java").exists():
            return candidate
    # 非 mac 包（zip/tar 根目录即 Home）
    for candidate in Path(extract_root).rglob("bin/java"):
        return candidate.parent.parent
    raise RuntimeError("解压后未找到 JDK Home 目录")


# ---------- 第 2 步：mpxj 及传递依赖 ----------

class PomResolver:
    """最小化 Maven POM 解析：parent 属性链、dependencyManagement、properties 插值。"""

    def __init__(self) -> None:
        self._pom_cache = {}

    def pom(self, group, artifact, version):
        key = (group, artifact)
        if key in self._pom_cache:
            cached = self._pom_cache[key]
            if cached["version"] == version:
                return cached
        xml = ET.fromstring(http_get_bytes(self.pom_url(group, artifact, version)))
        data = self._parse_pom(xml, group, artifact, version)
        self._pom_cache[key] = data
        return data

    def pom_url(self, group, artifact, version) -> str:
        return f"{MAVEN_BASE}/{group.replace('.', '/')}/{artifact}/{version}/{artifact}-{version}.pom"

    def jar_url(self, group, artifact, version) -> str:
        return f"{MAVEN_BASE}/{group.replace('.', '/')}/{artifact}/{version}/{artifact}-{version}.jar"

    def _parse_pom(self, xml: ET.Element, group: str, artifact: str, version: str) -> dict:
        parent = xml.find(f"{NS}parent")
        parent_data = None
        if parent is not None:
            pg = self._text(parent, "groupId")
            pa = self._text(parent, "artifactId")
            pv = self._text(parent, "version")
            parent_data = self.pom(pg, pa, pv)
        properties = {}
        if parent_data:
            properties.update(parent_data["properties"])
        props_el = xml.find(f"{NS}properties")
        if props_el is not None:
            for child in props_el:
                tag = child.tag.replace(NS, "")
                properties[tag] = child.text or ""
        properties["project.version"] = version
        properties["project.groupId"] = group
        properties["project.artifactId"] = artifact
        dep_mgmt = {}
        if parent_data:
            dep_mgmt.update(parent_data["depMgmt"])
        mgmt_el = xml.find(f"{NS}dependencyManagement")
        if mgmt_el is not None:
            for dep in mgmt_el.findall(f"{NS}dependencies/{NS}dependency"):
                dep_type = self._text(dep, "type") or "jar"
                dep_scope = self._text(dep, "scope")
                if dep_type == "pom" and dep_scope == "import":
                    # BOM import：递归拉取 BOM，合并其 dependencyManagement（本地条目优先）
                    bom_g = self._text(dep, "groupId")
                    bom_a = self._text(dep, "artifactId")
                    bom_v = self._interpolate(self._text(dep, "version"), properties)
                    if bom_g and bom_a and bom_v:
                        bom = self.pom(bom_g, bom_a, bom_v)
                        for bk, bv in bom["depMgmt"].items():
                            dep_mgmt.setdefault(bk, bv)
                    continue
                key = (self._text(dep, "groupId"), self._text(dep, "artifactId"))
                managed_version = self._text(dep, "version")
                if managed_version:
                    dep_mgmt[key] = managed_version
        dependencies = []
        deps_el = xml.find(f"{NS}dependencies")
        if deps_el is not None:
            for dep in deps_el.findall(f"{NS}dependency"):
                dependencies.append({
                    "groupId": self._text(dep, "groupId"),
                    "artifactId": self._text(dep, "artifactId"),
                    "version": self._text(dep, "version"),
                    "scope": self._text(dep, "scope"),
                    "optional": (dep.find(f"{NS}optional") is not None
                                 and (dep.find(f"{NS}optional").text or "").strip() == "true"),
                    "type": self._text(dep, "type") or "jar",
                    "exclusions": self._exclusions(dep),
                })
        return {
            "version": version,
            "packaging": self._text(xml, "packaging") or "jar",
            "properties": properties,
            "depMgmt": dep_mgmt,
            "dependencies": dependencies,
        }

    def _exclusions(self, dep: ET.Element):
        out = set()
        exclusions = dep.find(f"{NS}exclusions")
        if exclusions is not None:
            for exc in exclusions.findall(f"{NS}exclusion"):
                out.add((self._text(exc, "groupId"), self._text(exc, "artifactId")))
        return out

    @staticmethod
    def _text(element: ET.Element, tag: str) -> str:
        child = element.find(f"{NS}{tag}")
        return (child.text or "").strip() if child is not None else ""

    def resolve_version(self, dep, pom) -> str:
        """依赖版本：显式声明 > dependencyManagement（含 parent 链，插值）> 覆盖表。"""
        version = self._interpolate(dep["version"], pom["properties"])
        if version:
            return version
        managed = pom["depMgmt"].get((dep["groupId"], dep["artifactId"]))
        if managed:
            interpolated = self._interpolate(managed, pom["properties"])
            if interpolated and not interpolated.startswith("${"):
                return interpolated
        override = VERSION_OVERRIDES.get((dep["groupId"], dep["artifactId"]))
        if override:
            return override
        raise RuntimeError(
            f"无法解析依赖版本：{dep['groupId']}:{dep['artifactId']}"
            f"（请在 VERSION_OVERRIDES 补充）"
        )

    def _interpolate(self, value, properties):
        if value is None:
            return None
        result = value
        for _ in range(6):
            start = result.find("${")
            if start == -1:
                break
            end = result.find("}", start)
            if end == -1:
                break
            key = result[start + 2:end]
            replacement = properties.get(key)
            if replacement is None:
                break
            result = result[:start] + replacement + result[end + 1:]
        return result


def latest_mpxj_version() -> str:
    xml = ET.fromstring(http_get_bytes(f"{MAVEN_BASE}/net/sf/mpxj/mpxj/maven-metadata.xml"))
    versions_el = xml.find("versioning/versions")
    if versions_el is None:
        raise RuntimeError("maven-metadata.xml 缺少 versions 节点")
    versions = [v.text or "" for v in versions_el.findall("version")]
    stable = [v for v in versions if v and "-" not in v.lower()]
    return stable[-1]


def resolve_dependencies(resolver: PomResolver, group, artifact, version):
    """广度优先递归拉取 compile/runtime 依赖（排除 optional/test），GA 去重。"""
    queue = [(group, artifact, version, frozenset())]
    resolved = {}
    while queue:
        g, a, v, excluded = queue.pop(0)
        key = (g, a)
        if key in resolved or (g, a) in excluded:
            continue
        pom = resolver.pom(g, a, v)
        resolved[key] = {"group": g, "artifact": a, "version": v, "packaging": pom["packaging"]}
        for dep in pom["dependencies"]:
            dep_g = resolver._interpolate(dep["groupId"], pom["properties"])
            dep_a = resolver._interpolate(dep["artifactId"], pom["properties"])
            if (dep["scope"] in ("test", "provided", "system")
                    or dep["optional"] or dep["type"] != "jar"):
                continue
            dep_version = resolver.resolve_version(
                {"groupId": dep_g, "artifactId": dep_a, "version": dep["version"]}, pom)
            if not dep_version or dep_version.startswith("${"):
                continue
            merged_excluded = frozenset(excluded | set(dep["exclusions"]) | {(g, a)})
            queue.append((dep_g, dep_a, dep_version, merged_excluded))
    return [resolved[k] for k in resolved]


def install_jars(force: bool) -> str:
    resolver = PomResolver()
    version = latest_mpxj_version()
    marker = PKG_DIR / "lib" / f"mpxj-{version}.jar"
    if not force and marker.is_file():
        log(f"2/5 mpxj {version} 已存在，跳过下载")
        (PKG_DIR / "mpxj.version").write_text(version, encoding="utf-8")
        return version
    log(f"2/5 拉取 mpxj {version} 及传递依赖（Maven Central）…")
    coords = resolve_dependencies(resolver, MPXJ_COORD[0], MPXJ_COORD[1], version)
    lib_dir = PKG_DIR / "lib"
    lib_dir.mkdir(parents=True, exist_ok=True)
    for coord in coords:
        jar_path = lib_dir / f"{coord['artifact']}-{coord['version']}.jar"
        if jar_path.is_file():
            continue
        url = resolver.jar_url(coord["group"], coord["artifact"], coord["version"])
        log(f"2/5 下载 {coord['group']}:{coord['artifact']}:{coord['version']}")
        jar_path.write_bytes(http_get_bytes(url, timeout=600))
    (PKG_DIR / "mpxj.version").write_text(version, encoding="utf-8")
    log(f"2/5 lib/ 共 {len(list(lib_dir.glob('*.jar')))} 个 jar")
    return version


# ---------- 第 3 步：编译 sidecar ----------

def compile_sidecar() -> None:
    javac = PKG_DIR / "jre" / "bin" / "javac"
    jar_tool = PKG_DIR / "jre" / "bin" / "jar"
    sources = sorted(SIDECAR_SRC.rglob("*.java"))
    if not javac.is_file():
        raise RuntimeError(f"缺少 javac（便携 JDK 不完整）：{javac}")
    classes = PKG_DIR / "classes"
    if classes.exists():
        shutil.rmtree(classes)
    classes.mkdir(parents=True)
    log(f"3/5 javac 编译 sidecar（{len(sources)} 个源文件）…")
    subprocess.run(
        [str(javac), "-encoding", "UTF-8", "-cp", f"{PKG_DIR / 'lib'}/*",
         "-d", str(classes), *[str(s) for s in sources]],
        cwd=REPO_ROOT, check=True,
    )
    # thin jar：Main-Class + Class-Path 指向 lib/*.jar（相对路径，转换器目录内启动）
    libs = sorted((PKG_DIR / "lib").glob("*.jar"))
    class_path = " ".join(f"lib/{jar.name}" for jar in libs)
    manifest = _wrap_manifest_lines(f"Class-Path: {class_path}\n")
    manifest_path = PKG_DIR / ".manifest.tmp"
    manifest_path.write_text(
        "Manifest-Version: 1.0\n"
        + f"Main-Class: com.planmini.mpp.MppSidecar\n{manifest}",
        encoding="utf-8",
    )
    jar_file = PKG_DIR / "mpp-sidecar.jar"
    if jar_file.exists():
        jar_file.unlink()
    subprocess.run(
        [str(jar_tool), "--create", "--file", str(jar_file),
         "--manifest", str(manifest_path), "-C", str(classes), "."],
        cwd=REPO_ROOT, check=True,
    )
    manifest_path.unlink()
    log(f"3/5 mpp-sidecar.jar 编译完成（Class-Path {len(libs)} 个 jar）")


def _wrap_manifest_lines(line: str) -> str:
    """Manifest 规范：逻辑行按字节 ≤72 拆分，续行前导空格。"""
    out = []
    current = line
    while len(current.encode("utf-8")) > 72:
        cut = 70
        while cut > 0 and len(current[:cut].encode("utf-8")) > 70:
            cut -= 1
        out.append(current[:cut] + "\n")
        current = " " + current[cut:]
    out.append(current + "\n")
    return "".join(out)


# ---------- 第 4 步：启动脚本 ----------

def write_launchers() -> None:
    command = PKG_DIR / "启动转换器.command"
    command.write_text(
        "#!/bin/bash\n"
        "# PlanMini 本地 .mpp 转换器（D-80）：双击启动，前台运行，关窗口或 Ctrl+C 停止\n"
        'cd "$(dirname "$0")"\n'
        'exec ./jre/bin/java -jar mpp-sidecar.jar\n',
        encoding="utf-8",
    )
    command.chmod(0o755)
    bat = PKG_DIR / "启动转换器.bat"
    bat.write_text(
        "@echo off\r\n"
        "rem PlanMini 本地 .mpp 转换器（D-80）：双击启动，关窗口停止\r\n"
        "cd /d \"%~dp0\"\r\n"
        "\"jre\\bin\\java.exe\" -jar mpp-sidecar.jar\r\n",
        encoding="utf-8",
    )
    log("4/5 启动脚本已写入（启动转换器.command / 启动转换器.bat）")


# ---------- 第 5 步：自检 ----------

def self_test() -> None:
    java_bin = PKG_DIR / "jre" / "bin" / "java"
    log("5/5 自检：后台启动 sidecar 并轮询 /health …")
    process = subprocess.Popen(
        [str(java_bin), "-jar", "mpp-sidecar.jar"],
        cwd=PKG_DIR, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    try:
        for _ in range(40):
            time.sleep(0.5)
            try:
                with urllib.request.urlopen("http://127.0.0.1:8377/health", timeout=2) as response:
                    payload = json.loads(response.read().decode("utf-8"))
                if payload.get("ok"):
                    log(f"5/5 自检通过：/health ok, mpxj={payload.get('mpxj')}")
                    return
            except (OSError, json.JSONDecodeError):
                continue
        raise RuntimeError("自检失败：/health 未在 20s 内返回 ok（端口被占用？）")
    finally:
        process.terminate()
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()


def main() -> int:
    parser = argparse.ArgumentParser(description="产出本地 .mpp 转换器包（D-80）")
    parser.add_argument("--force", action="store_true", help="忽略已有产物，全部重新下载")
    parser.add_argument("--skip-selftest", action="store_true", help="跳过末尾自检")
    args = parser.parse_args()

    PKG_DIR.mkdir(parents=True, exist_ok=True)
    try:
        install_jre(args.force)
        version = install_jars(args.force)
        compile_sidecar()
        write_launchers()
        if not args.skip_selftest:
            self_test()
    except (OSError, RuntimeError, subprocess.CalledProcessError, json.JSONDecodeError) as error:
        log(f"失败：{error}")
        if "urlopen error" in str(error) or "timed out" in str(error).lower():
            log("网络不可达：Adoptium / Maven Central 需可直连（或配置代理后重试）")
        return 1
    log(f"完成：{PKG_DIR}（mpxj {version}）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
