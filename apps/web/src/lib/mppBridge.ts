/**
 * 本地 .mpp 转换 sidecar 桥（D-80）。
 * sidecar：127.0.0.1:8377，JDK HttpServer（apps/sidecar-mpp/），数据不出本机。
 * probeConverter 探测是否在运行；convertMpp 上传原始 .mpp 字节换 PlanMiniFile JSON。
 */

const BASE = 'http://127.0.0.1:8377';

export interface ConverterProbe {
  ok: true;
  mpxj: string;
}

export interface MppReportWarning {
  code: string;
  message: string;
  source?: string | null;
}

/** sidecar 返回的 importReport（原样展示，不参与校验） */
export interface MppImportReport {
  sourceFormat: string;
  mpxjVersion: string;
  taskCount: number;
  milestoneCount: number;
  dependencyCount: number;
  warnings: MppReportWarning[];
  ignored: string[];
}

/** 探测失败（未安装/未启动/超时）返回 null */
export async function probeConverter(timeoutMs = 1500): Promise<ConverterProbe | null> {
  try {
    const response = await fetchWithTimeout(`${BASE}/health`, timeoutMs);
    if (!response.ok) return null;
    const body = (await response.json()) as unknown;
    if (!isProbe(body) || body.ok !== true) return null;
    return body;
  } catch {
    return null;
  }
}

export class MppConvertError extends Error {
  readonly code: string;

  constructor(code: string, detail: string) {
    super(detail);
    this.name = 'MppConvertError';
    this.code = code;
  }
}

export interface MppConversion {
  /** PlanMiniFile JSON 文本（format:planmini），交给 parseProjectFile 校验导入 */
  fileText: string;
  report: MppImportReport;
  mpxjVersion: string;
}

/** 上传原始 .mpp 字节 → PlanMiniFile JSON；失败抛 MppConvertError */
export async function convertMpp(file: File): Promise<MppConversion> {
  let response: Response;
  try {
    response = await fetch(`${BASE}/convert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file,
    });
  } catch (error) {
    throw new MppConvertError(
      'SIDECAR_UNREACHABLE',
      error instanceof Error ? `无法连接本地转换器：${error.message}` : '无法连接本地转换器',
    );
  }
  let body: unknown;
  try {
    body = (await response.json()) as unknown;
  } catch {
    throw new MppConvertError('BAD_RESPONSE', '本地转换器返回了无法解析的响应');
  }
  if (isErrorBody(body)) {
    throw new MppConvertError(body.error, body.detail || '转换失败');
  }
  if (!isConversionBody(body)) {
    throw new MppConvertError('BAD_RESPONSE', '本地转换器响应结构不符合预期');
  }
  return {
    fileText: JSON.stringify(body),
    report: body.importReport,
    mpxjVersion: body.importReport.mpxjVersion || 'unknown',
  };
}

/** 轮询 /health 直到 sidecar 上线（「启动转换器后重试」用） */
export async function waitConverterOnline(
  maxWaitMs = 60_000,
  intervalMs = 2000,
): Promise<ConverterProbe | null> {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    const probe = await probeConverter(1500);
    if (probe) return probe;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  return null;
}

function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

// ---------- 结构守卫（unknown 收窄，禁 any） ----------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isProbe(value: unknown): value is ConverterProbe {
  return isRecord(value) && value['ok'] === true && typeof value['mpxj'] === 'string';
}

function isErrorBody(value: unknown): value is { error: string; detail: string } {
  return isRecord(value) && typeof value['error'] === 'string';
}

function isReportWarning(value: unknown): value is MppReportWarning {
  return (
    isRecord(value) && typeof value['code'] === 'string' && typeof value['message'] === 'string'
  );
}

function isReport(value: unknown): value is MppImportReport {
  if (!isRecord(value)) return false;
  const warnings = value['warnings'];
  return (
    typeof value['mpxjVersion'] === 'string' &&
    typeof value['taskCount'] === 'number' &&
    typeof value['milestoneCount'] === 'number' &&
    typeof value['dependencyCount'] === 'number' &&
    Array.isArray(warnings) &&
    warnings.every(isReportWarning) &&
    Array.isArray(value['ignored'])
  );
}

function isConversionBody(value: unknown): value is { importReport: MppImportReport } {
  return isRecord(value) && isReport(value['importReport']);
}
