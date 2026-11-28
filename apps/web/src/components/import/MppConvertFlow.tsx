/**
 * .mpp 本地转换流程 UI（D-80）：导入向导检测到 .mpp 时接管。
 * ① sidecar 运行中 → 转换 → 展示 importReport（任务/依赖/里程碑数 + 警告）
 *    → 「创建新项目」走 JSON 导入链路（parseProjectFile + importProject）；
 * ② sidecar 未运行 → 引导面板：安装/启动指引 + 复制启动命令 + 轮询 /health 上线后自动继续。
 * 全程数据不出本机（POST 到 127.0.0.1:8377，无第三方服务）。
 */
import { useEffect, useRef, useState } from 'react';
import type { MppImportReport } from '../../lib/mppBridge';
import {
  convertMpp,
  MppConvertError,
  probeConverter,
  waitConverterOnline,
} from '../../lib/mppBridge';

type MppPhase = 'probing' | 'noSidecar' | 'converting' | 'ready' | 'waiting';

interface MppConvertFlowProps {
  file: File;
  /** 转换成功且用户确认创建：交出 PlanMiniFile JSON 文本（含 importReport） */
  onImport(fileText: string): Promise<void>;
  onCancel(): void;
}

export function MppConvertFlow({ file, onImport, onCancel }: MppConvertFlowProps) {
  const [phase, setPhase] = useState<MppPhase>('probing');
  const [report, setReport] = useState<MppImportReport | null>(null);
  const [fileText, setFileText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mpxjVersion, setMpxjVersion] = useState('');
  const [creating, setCreating] = useState(false);
  const fileRef = useRef<File>(file);

  useEffect(() => {
    void startConvert();
    // 仅首次挂载执行一次（file 变化时 ImportWizard 会整体重挂本组件）
  }, []);

  /** 探测 → 在线即转换；离线进入引导面板 */
  const startConvert = async (): Promise<void> => {
    setError(null);
    setPhase('probing');
    const probe = await probeConverter();
    if (!probe) {
      setPhase('noSidecar');
      return;
    }
    setMpxjVersion(probe.mpxj);
    await runConvert();
  };

  const runConvert = async (): Promise<void> => {
    setPhase('converting');
    try {
      const conversion = await convertMpp(fileRef.current);
      setReport(conversion.report);
      setFileText(conversion.fileText);
      setMpxjVersion(conversion.mpxjVersion);
      setPhase('ready');
    } catch (err) {
      setError(
        err instanceof MppConvertError
          ? `转换失败：${err.message}`
          : '转换失败：未知错误，请查看转换器窗口日志',
      );
      setPhase('noSidecar');
    }
  };

  /** 「启动转换器后重试」：轮询 /health 直到上线自动继续 */
  const waitAndRetry = async (): Promise<void> => {
    setPhase('waiting');
    const probe = await waitConverterOnline();
    if (!probe) {
      setError('等待超时：60 秒内未检测到本地转换器（127.0.0.1:8377）。请确认已启动后重试。');
      setPhase('noSidecar');
      return;
    }
    setMpxjVersion(probe.mpxj);
    await runConvert();
  };

  const handleCreate = async (): Promise<void> => {
    if (!fileText || creating) return;
    setCreating(true);
    try {
      await onImport(fileText);
    } catch (err) {
      setError(err instanceof Error ? `导入失败：${err.message}` : '导入失败：未知错误');
      setPhase('noSidecar');
    } finally {
      setCreating(false);
    }
  };

  if (phase === 'ready' && report) {
    return (
      <ReadyPanel
        report={report}
        mpxjVersion={mpxjVersion}
        fileName={file.name}
        creating={creating}
        onCreate={() => void handleCreate()}
        onCancel={onCancel}
      />
    );
  }
  if (phase === 'noSidecar' || phase === 'waiting') {
    return (
      <SetupPanel
        waiting={phase === 'waiting'}
        error={error}
        onRetry={() => void waitAndRetry()}
        onRestart={() => void startConvert()}
        onCancel={onCancel}
      />
    );
  }
  return (
    <div className="mt-4 space-y-3" data-testid="mpp-converting">
      <p className="text-sm text-slate-600">
        {phase === 'probing' ? '正在检测本地转换器…' : '正在本地转换 .mpp 文件…（数据不出本机）'}
      </p>
      {error ? <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p> : null}
    </div>
  );
}

/** 转换成功：importReport 原样展示 + 创建新项目 */
function ReadyPanel({
  report,
  mpxjVersion,
  fileName,
  creating,
  onCreate,
  onCancel,
}: {
  report: MppImportReport;
  mpxjVersion: string;
  fileName: string;
  creating: boolean;
  onCreate(): void;
  onCancel(): void;
}) {
  return (
    <div className="mt-4 space-y-4" data-testid="mpp-ready">
      <p className="text-sm text-slate-600">
        文件：<span data-testid="mpp-file-name">{fileName}</span> · 转换器 MPXJ {mpxjVersion}
      </p>
      <div className="flex gap-6 text-sm text-slate-700" data-testid="mpp-counts">
        <span>任务 {report.taskCount}</span>
        <span>里程碑 {report.milestoneCount}</span>
        <span>依赖 {report.dependencyCount}</span>
        <span>警告 {report.warnings.length}</span>
      </div>
      {report.warnings.length > 0 ? (
        <div className="rounded border border-amber-300 bg-amber-50 p-3" data-testid="mpp-warnings">
          <h4 className="text-sm font-medium text-slate-800">
            警告（共 {report.warnings.length} 条）
          </h4>
          <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-slate-600">
            {report.warnings.slice(0, 20).map((warning, index) => (
              <li key={index}>
                {warning.source ? `[${warning.source}] ` : ''}
                {warning.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {report.ignored.length > 0 ? (
        <div className="rounded border border-slate-200 bg-slate-50 p-3" data-testid="mpp-ignored">
          <h4 className="text-sm font-medium text-slate-800">未导入内容</h4>
          <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-slate-500">
            {report.ignored.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="text-xs text-slate-500">
        导入为新项目，不覆盖现有项目；日期由 PlanMini 按依赖重算。转换全程在本机完成，数据不出本机。
      </p>
      <div className="flex justify-end gap-3">
        <button
          type="button"
          className="rounded border border-slate-300 px-4 py-2 text-sm
          text-slate-600 hover:bg-slate-100"
          onClick={onCancel}
          data-testid="mpp-cancel"
        >
          取消
        </button>
        <button
          type="button"
          className="rounded bg-blue-600 px-4 py-2 text-sm font-medium
          text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          onClick={onCreate}
          disabled={creating}
          data-testid="mpp-create"
        >
          {creating ? '创建中…' : '创建新项目'}
        </button>
      </div>
    </div>
  );
}

/** sidecar 未运行：安装/启动引导 + 轮询重试 */
function SetupPanel({
  waiting,
  error,
  onRetry,
  onRestart,
  onCancel,
}: {
  waiting: boolean;
  error: string | null;
  onRetry(): void;
  onRestart(): void;
  onCancel(): void;
}) {
  const [copied, setCopied] = useState(false);
  const launchCommand = '.local/mpp-converter/启动转换器.command';

  const copyCommand = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(launchCommand);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="mt-4 space-y-4" data-testid="mpp-setup">
      <p className="text-sm text-slate-700">
        检测到 <span className="font-medium">.mpp</span> 文件需要本地转换器（一次性安装， 约
        50–200MB）。转换器运行在本机 127.0.0.1:8377，
        <span className="font-medium">数据不出本机</span>。
      </p>
      <ol className="list-inside list-decimal space-y-2 text-sm text-slate-600">
        <li>
          首次安装：终端在仓库根目录运行
          <code className="mx-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs">
            python3 scripts/fetch-mpp-converter.py
          </code>
          （详见 docs/MPP-CONVERTER.md）
        </li>
        <li>
          启动：双击
          <code className="mx-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs">{launchCommand}</code>
          <button
            type="button"
            className="ml-2 text-xs text-blue-600 hover:underline"
            onClick={() => void copyCommand()}
            data-testid="mpp-copy-command"
          >
            {copied ? '已复制' : '复制启动命令'}
          </button>
        </li>
        <li>启动后点击下方按钮，检测到转换器在线会自动继续导入</li>
      </ol>
      {waiting ? (
        <p className="text-sm text-slate-500" data-testid="mpp-waiting">
          正在等待本地转换器上线（127.0.0.1:8377）…
        </p>
      ) : null}
      {error ? (
        <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-600" data-testid="mpp-error">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-3">
        <button
          type="button"
          className="rounded border border-slate-300 px-4 py-2 text-sm
          text-slate-600 hover:bg-slate-100"
          onClick={onCancel}
          data-testid="mpp-cancel"
        >
          取消
        </button>
        <button
          type="button"
          className="rounded border border-blue-300 px-4 py-2 text-sm
          text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
          onClick={onRestart}
          data-testid="mpp-recheck"
        >
          重新检测
        </button>
        <button
          type="button"
          className="rounded bg-blue-600 px-4 py-2 text-sm font-medium
          text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          onClick={onRetry}
          disabled={waiting}
          data-testid="mpp-retry"
        >
          {waiting ? '等待上线…' : '启动转换器后重试'}
        </button>
      </div>
    </div>
  );
}
