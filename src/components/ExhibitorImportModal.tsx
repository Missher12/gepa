import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, LoaderCircle, Upload, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { flushPendingSave, importExhibitors, refreshAppState, verifyEventIdentities } from '../api';
import { type Event, ID_LABELS, systemSettings } from '../store';
import {
  mapExhibitorImportRows,
  type ExhibitorImportRow,
  type ExhibitorImportRowError,
} from '../utils/exhibitorImport';
import { generateBusinessPassword } from '../utils/businessPassword';
import { parseCsv } from '../utils/csv';
import { downloadXlsx } from '../utils/xlsx';

type Props = {
  event: Event;
  onClose: () => void;
  onImported: (addedCount: number) => void;
};

type ParseState = {
  rows: ExhibitorImportRow[];
  errors: ExhibitorImportRowError[];
  error: string | null;
};

const emptyParseState: ParseState = { rows: [], errors: [], error: null };

const templateRows = [
  ['展商名称', '摊位号', '展商类型', '自定义UID', '联系人姓名', '手机区号', '手机号', '证件类型', '证件号码', '限制人数', '商务密码', '密码过期时间'],
  ['示例科技有限公司', 'A-001', '展商', 'EXAMPLE-001', '张三', '+86', '13800138000', '身份证', '11010519491231002X', '50', '', '2026-12-31 18:00'],
];

export default function ExhibitorImportModal({ event, onClose, onImported }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [parseState, setParseState] = useState<ParseState>(emptyParseState);
  const [parsing, setParsing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [importedRows, setImportedRows] = useState<Array<ExhibitorImportRow & { password: string }>>([]);
  const [verificationProgress, setVerificationProgress] = useState<{ completed: number; total: number } | null>(null);

  const errorsByRow = useMemo(() => {
    const grouped = new Map<number, string[]>();
    for (const error of parseState.errors) {
      const current = grouped.get(error.sourceRow) || [];
      current.push(error.message);
      grouped.set(error.sourceRow, current);
    }
    return grouped;
  }, [parseState.errors]);

  const resetFile = () => {
    setFileName('');
    setParseState(emptyParseState);
    setSubmitError('');
    if (inputRef.current) inputRef.current.value = '';
  };

  const close = () => {
    if (submitting) return;
    setImportedRows([]);
    onClose();
  };

  const downloadTemplate = async () => {
    try {
      await downloadXlsx('展商批量导入模板.xlsx', templateRows, '展商导入模板');
    } catch {
      toast.error('模板下载失败，请稍后重试');
    }
  };

  const parseFile = async (file: File) => {
    setParsing(true);
    setSubmitError('');
    setImportedRows([]);
    setFileName(file.name);
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('文件不能超过 5 MB');
      const extension = file.name.toLowerCase().split('.').pop();
      let rawRows: unknown[][];
      if (extension === 'csv') {
        rawRows = parseCsv(await file.text());
      } else if (extension === 'xlsx') {
        const { default: readXlsxFile } = await import('read-excel-file');
        rawRows = await readXlsxFile(file) as unknown[][];
      } else {
        throw new Error('仅支持 .xlsx 或 .csv 文件');
      }
      setParseState(mapExhibitorImportRows(rawRows));
    } catch (error) {
      setParseState({ rows: [], errors: [], error: error instanceof Error ? error.message : '文件解析失败' });
    } finally {
      setParsing(false);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void parseFile(file);
  };

  const submit = async () => {
    if (submitting || parseState.rows.length === 0 || parseState.errors.length > 0 || parseState.error) return;
    setSubmitting(true);
    setSubmitError('');
    const rowsWithPasswords = parseState.rows.map(row => ({
      ...row,
      password: row.password || generateBusinessPassword(),
    }));
    try {
      await flushPendingSave();
      const identityVerificationReceipts: string[] = [];
      if (event.identityVerificationEnabled === true) {
        const identityRows = rowsWithPasswords.filter(row => row.idType === 'idcard');
        setVerificationProgress({ completed: 0, total: identityRows.length });
        for (let index = 0; index < identityRows.length; index += 50) {
          const chunk = identityRows.slice(index, index + 50);
          const results = await verifyEventIdentities(event.id, 'exhibitor', chunk.map(row => ({
            clientRef: `import-${row.sourceRow}`,
            name: row.contactName,
            idType: row.idType,
            idNumber: row.idNumber,
          })));
          const failed = results.find(result => result.status !== 'verified' && result.status !== 'local_only');
          if (failed) {
            const sourceRow = Number(failed.clientRef.replace('import-', '')) || chunk[0]?.sourceRow;
            const reason = failed.outcome === 'mismatched'
              ? '姓名与身份证信息不一致'
              : failed.outcome === 'not_found'
                ? '未查询到对应身份信息'
                : failed.outcome === 'unavailable'
                  ? '核验服务暂不可用'
                  : '姓名或身份证格式不正确';
            throw new Error(`第 ${sourceRow} 行身份核验未通过：${reason}`);
          }
          for (const result of results) {
            if (result.status === 'verified' && result.receipt) identityVerificationReceipts.push(result.receipt);
          }
          setVerificationProgress({ completed: Math.min(index + chunk.length, identityRows.length), total: identityRows.length });
        }
      }
      const result = await importExhibitors(event.id, rowsWithPasswords, identityVerificationReceipts);
      await refreshAppState();
      setImportedRows(rowsWithPasswords);
      onImported(result.addedCount);
      toast.success(`已导入 ${result.addedCount} 个展商`);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : '批量导入失败，请稍后重试');
    } finally {
      setVerificationProgress(null);
      setSubmitting(false);
    }
  };

  const downloadCredentials = async () => {
    if (importedRows.length === 0) return;
    const domain = systemSettings.customDomain
      ? (systemSettings.customDomain.startsWith('http') ? systemSettings.customDomain : `https://${systemSettings.customDomain}`)
      : window.location.origin;
    const portalUrl = `${domain}${systemSettings.portalPath}/${event.id}`;
    const rows = [[
      '活动名称', '展商名称', '摊位号', '联系人姓名', '手机区号', '手机号',
      '证件类型', '证件号码', '展商入口', '初始商务密码', '密码过期时间',
    ]];
    for (const row of importedRows) {
      rows.push([
        event.title,
        row.name,
        row.boothNumber,
        row.contactName,
        row.phoneCode,
        row.phone,
        ID_LABELS[row.idType],
        row.idNumber,
        portalUrl,
        row.password,
        row.passwordExpiry || '永久有效',
      ]);
    }
    const safeName = event.title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || '活动';
    try {
      await downloadXlsx(`${safeName}-展商初始账号.xlsx`, rows, '展商初始账号');
      toast.success('初始账号表已下载，请妥善保管');
    } catch {
      toast.error('初始账号表下载失败');
    }
  };

  const canSubmit = parseState.rows.length > 0 && parseState.errors.length === 0 && !parseState.error && !parsing;

  return (
    <div className="fixed inset-0 z-[220] flex items-center justify-center p-3 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="exhibitor-import-title">
      <button type="button" aria-label="关闭批量导入" className="absolute inset-0 bg-slate-950/45 backdrop-blur-sm" onClick={close} />
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="relative z-10 flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 id="exhibitor-import-title" className="text-lg font-black text-slate-900">批量导入展商</h2>
            <p className="mt-1 truncate text-xs text-slate-500">{event.title} · 单次最多 500 条，发现错误时整批不会写入</p>
          </div>
          <button type="button" onClick={close} disabled={submitting} className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40" title="关闭">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
          {importedRows.length > 0 ? (
            <div className="flex min-h-[300px] flex-col items-center justify-center rounded-2xl border border-[#E2E6EE] bg-[#F5F7FA] px-5 text-center">
              <CheckCircle2 className="h-12 w-12 text-[#2C3242]" />
              <h3 className="mt-4 text-lg font-black text-slate-900">{importedRows.length} 个展商已全部导入</h3>
              <p className="mt-2 max-w-lg text-sm leading-6 text-slate-600">初始商务密码只保留在当前弹窗内。建议现在下载账号表，关闭弹窗后不会再次从服务器明文读取。</p>
              <button type="button" onClick={() => void downloadCredentials()} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full nixtio-pill-dark px-5 text-sm font-bold text-white shadow-sm">
                <Download className="h-4 w-4" /> 下载初始账号表
              </button>
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                <label className="flex min-h-24 cursor-pointer items-center gap-4 rounded-2xl border-2 border-dashed border-[#D5DAE5] bg-[#F5F7FA] px-4 py-4 transition-colors hover:border-[#9CA5B8] hover:bg-[#EEF1F6]">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-[#2C3242] shadow-sm"><Upload className="h-5 w-5" /></span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-slate-800">{fileName || '选择 .xlsx 或 .csv 文件'}</span>
                    <span className="mt-1 block text-xs text-slate-500">文件不超过 5 MB；浏览器先校验，不上传原文件</span>
                  </span>
                  <input ref={inputRef} type="file" accept=".xlsx,.csv" onChange={handleFileChange} className="sr-only" />
                </label>
                <button type="button" onClick={() => void downloadTemplate()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 shadow-sm hover:border-[#9CA5B8] hover:text-[#11131D] sm:min-h-24">
                  <FileSpreadsheet className="h-5 w-5" /> 下载导入模板
                </button>
              </div>

              {parsing && (
                <div className="flex min-h-28 items-center justify-center gap-2 rounded-2xl bg-slate-50 text-sm font-semibold text-slate-500">
                  <LoaderCircle className="h-5 w-5 animate-spin" /> 正在解析并校验文件…
                </div>
              )}

              {parseState.error && (
                <div className="flex gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{parseState.error}</span>
                </div>
              )}

              {!parsing && parseState.rows.length > 0 && (
                <section aria-labelledby="import-preview-title">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 id="import-preview-title" className="text-sm font-black text-slate-800">数据预览</h3>
                      <p className="mt-1 text-xs text-slate-500">共 {parseState.rows.length} 行 · {parseState.errors.length === 0 ? '全部校验通过' : `${parseState.errors.length} 个错误`}</p>
                    </div>
                    <button type="button" onClick={resetFile} className="min-h-11 rounded-xl px-3 text-xs font-bold text-slate-500 hover:bg-slate-100">重新选择</button>
                  </div>
                  <div className="max-h-[42dvh] overflow-auto rounded-xl border border-slate-200">
                    <table className="w-full min-w-[980px] border-collapse text-left text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-100 text-slate-500">
                        <tr>
                          <th className="px-3 py-3 font-bold">行</th>
                          <th className="px-3 py-3 font-bold">展商 / 摊位</th>
                          <th className="px-3 py-3 font-bold">联系人</th>
                          <th className="px-3 py-3 font-bold">证件</th>
                          <th className="px-3 py-3 font-bold">人数</th>
                          <th className="px-3 py-3 font-bold">错误</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {parseState.rows.slice(0, 100).map(row => {
                          const rowErrors = errorsByRow.get(row.sourceRow) || [];
                          return (
                            <tr key={row.sourceRow} className={rowErrors.length > 0 ? 'bg-rose-50/60' : ''}>
                              <td className="whitespace-nowrap px-3 py-3 stat-number text-slate-400">{row.sourceRow}</td>
                              <td className="px-3 py-3"><strong className="block text-slate-800">{row.name || '—'}</strong><span className="text-slate-500">{row.boothNumber || '—'} · {row.type}</span></td>
                              <td className="px-3 py-3"><span className="block text-slate-700">{row.contactName || '—'}</span><span className="stat-number text-slate-500">{row.phoneCode} {row.phone || '—'}</span></td>
                              <td className="px-3 py-3"><span className="block text-slate-700">{ID_LABELS[row.idType]}</span><span className="stat-number text-slate-500">{row.idNumber || '—'}</span></td>
                              <td className="px-3 py-3 stat-number text-slate-600">{row.maxAttendees}</td>
                              <td className="max-w-[280px] px-3 py-3 text-rose-600">{rowErrors.join('；') || <span className="text-[#2C3242] font-semibold">通过</span>}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {parseState.rows.length > 100 && <p className="mt-2 text-right text-xs text-slate-400">预览前 100 行，提交时仍会校验全部 {parseState.rows.length} 行</p>}
                </section>
              )}

              {submitError && (
                <div className="flex gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}
              {verificationProgress && verificationProgress.total > 0 && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm font-semibold text-indigo-700" aria-live="polite">
                  正在核验联系人身份：{verificationProgress.completed} / {verificationProgress.total}，可继续等待，无需重新上传文件
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3 sm:flex-row sm:justify-end sm:px-6">
          <button type="button" onClick={close} disabled={submitting} className="min-h-11 rounded-xl border border-slate-200 bg-white px-5 text-sm font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40">
            {importedRows.length > 0 ? '完成' : '取消'}
          </button>
          {importedRows.length === 0 && (
            <button type="button" onClick={() => void submit()} disabled={!canSubmit || submitting} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full nixtio-pill-dark px-5 text-sm font-bold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-40">
              {submitting && <LoaderCircle className="h-4 w-4 animate-spin" />}
              {verificationProgress
                ? `正在身份核验 ${verificationProgress.completed}/${verificationProgress.total}`
                : submitting
                  ? '正在原子导入…'
                  : `确认导入${parseState.rows.length > 0 ? ` ${parseState.rows.length} 条` : ''}`}
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
