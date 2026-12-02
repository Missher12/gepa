import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import toast from 'react-hot-toast';
import { X, Upload, Save, User, Mail } from 'lucide-react';
import { fetchMe, saveMe } from '../api';
import { prepareImageUpload } from '../utils/imageUploadPolicy';

interface ProfileModalProps {
  onClose: () => void;
  onSave: () => void;
}

export default function ProfileModal({ onClose, onSave }: ProfileModalProps) {
  const currentUser = localStorage.getItem('userName') || '超级管理员';

  const [formData, setFormData] = useState({
    name: currentUser,
    email: localStorage.getItem('userEmail') || '',
    avatar: localStorage.getItem('userAvatar') || '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const me = await fetchMe();
        if (me) {
          setFormData({
            name: me.name || currentUser,
            email: me.email || '',
            avatar: me.avatar || '',
          });
        }
      } catch {}
      setLoading(false);
    })();
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await saveMe({
        name: formData.name,
        email: formData.email,
        avatar: formData.avatar,
      });
      onSave();
      onClose();
    } catch (err) {
      console.error('保存个人资料失败', err);
      toast.error('保存个人资料失败，请稍后重试');
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const avatar = await prepareImageUpload(file);
      setFormData(prev => ({ ...prev, avatar }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '头像处理失败，请更换图片后重试');
    }
  };

  return (
    <>
      <div className="fixed inset-0 bg-slate-900/30 z-[200] transition-opacity" onClick={onClose}></div>
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 10 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-md liquid-glass-popover rounded-[26px] z-[210] overflow-hidden flex flex-col"
      >
        <div className="px-6 py-4 border-b border-[#E8ECF2] flex items-center justify-between bg-[#F7F8FB]/80">
          <h3 className="font-bold text-[#11131D] flex items-center gap-2">
            <User className="w-5 h-5 text-[#4B5568]" />
            个人资料设置
          </h3>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {loading ? (
          <div className="p-12 text-center text-slate-400 text-sm">加载中...</div>
        ) : (
          <div className="p-6 space-y-6 overflow-y-auto">
            <div className="flex flex-col items-center gap-4">
              <div className="w-24 h-24 rounded-full overflow-hidden border-4 border-white shadow-lg relative group bg-slate-100 flex items-center justify-center">
                {formData.avatar ? (
                  <img src={formData.avatar} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  <User className="w-10 h-10 text-slate-300" />
                )}
                <label htmlFor="avatar-upload-overlay" className="absolute inset-0 bg-slate-900/50 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer text-white">
                  <Upload className="w-6 h-6 mb-1 text-white" />
                </label>
              </div>
              <label htmlFor="avatar-upload-btn" className="cursor-pointer inline-flex items-center gap-2 bg-[#F1F3F7] border border-[#E2E6EE] text-[#2C3242] hover:bg-[#E5E8F0] px-4 py-2 rounded-full transition-colors text-xs font-bold leading-none shadow-xs active:scale-95">
                <Upload className="w-3.5 h-3.5" />
                上传新头像
              </label>
              <input id="avatar-upload-overlay" type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
              <input id="avatar-upload-btn" type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
            </div>

            <div className="space-y-4 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-slate-400" />
                  显示名称 / 用户名
                </label>
                <input
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  className="w-full bg-[#F5F7FA] border border-[#E2E6EE] text-[#11131D] px-3.5 py-2.5 rounded-xl focus:bg-white focus:border-[#2C3242]/50 focus:ring-2 focus:ring-[#2C3242]/10 outline-none transition-all text-sm font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  联系邮箱
                </label>
                <input
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  className="w-full bg-[#F5F7FA] border border-[#E2E6EE] text-[#11131D] px-3.5 py-2.5 rounded-xl focus:bg-white focus:border-[#2C3242]/50 focus:ring-2 focus:ring-[#2C3242]/10 outline-none transition-all text-sm font-medium"
                />
              </div>
            </div>
          </div>
        )}

        <div className="p-4 border-t border-[#E8ECF2] bg-[#F7F8FB]/80 flex justify-end gap-3">
          <button type="button" onClick={onClose} className="px-5 py-2 rounded-full bg-[#F1F3F7] hover:bg-[#E5E8F0] text-xs font-bold text-[#4E566E] transition-colors">
            取消
          </button>
          <button type="button" onClick={handleSave} disabled={loading || saving} className="flex items-center gap-2 nixtio-pill-dark text-white px-6 py-2 rounded-full text-xs font-bold transition-all active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed">
            <Save className="w-4 h-4" />
            {saving ? '保存中...' : '保存更改'}
          </button>
        </div>
      </motion.div>
    </>
  );
}
