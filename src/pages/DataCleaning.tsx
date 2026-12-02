import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import toast from 'react-hot-toast';
import { Database, FileSpreadsheet, Search, Trash2, Upload } from 'lucide-react';
import { parseCsv } from '../utils/csv';

export default function DataCleaning() {
  const [data, setData] = useState<Record<string, string>[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv')) {
      toast.error('仅支持 CSV 文件');
      e.target.value = '';
      return;
    }

    setIsUploading(true);
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const rows = parseCsv(String(evt.target?.result || ''));
        if (!rows.length) {
          toast.error('CSV 内容为空');
          return;
        }
        const loadedHeaders = rows[0].map((item) => String(item || '').trim()).filter(Boolean).slice(0, 100);
        const loadedData = rows.slice(1, 5001).map((row, index) => {
          const item: Record<string, string> = { _id: String(index + 1) };
          loadedHeaders.forEach((header, headerIndex) => {
            item[header] = row[headerIndex] !== undefined && row[headerIndex] !== null ? String(row[headerIndex]) : '';
          });
          return item;
        }).filter((row) => loadedHeaders.some((header) => row[header]));

        setHeaders(loadedHeaders);
        setData(loadedData);
      } catch {
        toast.error('解析失败，请确认 CSV 格式正确');
      } finally {
        setIsUploading(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsText(file);
  };

  const filteredData = useMemo(() => {
    if (!searchTerm) return data;
    const keyword = searchTerm.toLowerCase();
    return data.filter((row) => Object.values(row).some((value: string) => value.toLowerCase().includes(keyword)));
  }, [data, searchTerm]);

  const clearData = () => {
    setData([]);
    setHeaders([]);
    setSearchTerm('');
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full flex flex-col w-full pb-4">
      <div className="bento-card rounded-[22px] flex flex-col h-full overflow-hidden relative">
        {data.length === 0 ? (
          <div className="flex-1 flex flex-col border border-dashed border-[#CBD5E1] m-6 sm:m-8 rounded-[20px] items-center justify-center bg-[#F8FAFC] relative overflow-hidden group">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept=".csv,text/csv"
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
            />
            <div className="w-16 h-16 bg-[#F1F3F7] border border-[#E2E6EE] rounded-full flex items-center justify-center mb-5 group-hover:scale-105 transition-transform">
              <FileSpreadsheet className="w-7 h-7 text-[#4B5568]" />
            </div>
            <h3 className="text-lg font-bold text-[#0F172A] mb-2">上传 CSV 数据表</h3>
            <p className="text-sm text-[#64748B] max-w-[340px] text-center mb-7">
              支持快速解析 CSV 表头与内容，并在统一工作台内进行全局检索。
            </p>
            <button type="button" className="flex items-center gap-2 nixtio-pill-dark text-white px-6 py-2.5 rounded-full text-sm font-semibold transition-colors">
              <Upload className="w-4 h-4" />
              {isUploading ? '正在解析...' : '选择文件'}
            </button>
          </div>
        ) : (
          <>
            <div className="p-4 border-b border-[#E8ECF2] bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-[#F1F3F7] border border-[#E2E6EE] text-[#4B5568] flex items-center justify-center shrink-0">
                  <Database className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-bold text-[#0F172A] text-sm">数据处理工具</h2>
                  <p className="text-xs text-[#64748B] numeric-text">已载入 {data.length} 条记录</p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-72">
                  <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#94A3B8]" />
                  <input
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 bg-white border border-[#E2E8F0] rounded-full text-sm outline-none focus:border-[#2C3242]/50"
                    placeholder="搜索数据"
                  />
                </div>
                <button
                  type="button"
                  onClick={clearData}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full border border-rose-200 bg-rose-50 text-rose-600 text-xs font-semibold hover:bg-rose-100 transition-colors shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                  清空数据
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-white">
              <table className="w-full text-xs text-left">
                <thead className="sticky top-0 bg-[#F8FAFC] border-b border-[#E8ECF2] text-[#64748B]">
                  <tr>
                    {headers.map((header) => (
                      <th key={header} className="px-4 py-3 font-semibold whitespace-nowrap">{header}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredData.map((row) => (
                    <tr key={row._id} className="hover:bg-[#F8FAFC]">
                      {headers.map((header) => (
                        <td key={header} className="px-4 py-3 text-[#334155] max-w-[240px] truncate">{row[header]}</td>
                      ))}
                    </tr>
                  ))}
                  {filteredData.length === 0 && (
                    <tr>
                      <td colSpan={headers.length || 1} className="px-4 py-10 text-center text-[#94A3B8]">没有匹配的数据</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </motion.div>
  );
}
