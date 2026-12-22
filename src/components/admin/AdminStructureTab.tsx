import React, { useState } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Check, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { useAuth } from '../AuthContext';
import { useToast } from '../ToastContext';
import { recordActivityLog } from '../../lib/gamification';
import { btnPrimaryCls, Card, inputCls } from '../ui';
import type { AcademicConfigItem } from '../../lib/types';

type ConfigKey = 'branches' | 'academicYears' | 'semesters' | 'regulations';

interface AdminStructureTabProps {
  branches: AcademicConfigItem[];
  setBranches: React.Dispatch<React.SetStateAction<AcademicConfigItem[]>>;
  academicYears: AcademicConfigItem[];
  setAcademicYears: React.Dispatch<React.SetStateAction<AcademicConfigItem[]>>;
  semesters: AcademicConfigItem[];
  setSemesters: React.Dispatch<React.SetStateAction<AcademicConfigItem[]>>;
  regulations: AcademicConfigItem[];
  setRegulations: React.Dispatch<React.SetStateAction<AcademicConfigItem[]>>;
  onRefreshLogs: () => Promise<void>;
}

const LABELS: Record<ConfigKey, string> = {
  branches: 'Branches',
  academicYears: 'Academic Years',
  semesters: 'Semesters',
  regulations: 'Regulations',
};

export function AdminStructureTab({
  branches,
  setBranches,
  academicYears,
  setAcademicYears,
  semesters,
  setSemesters,
  regulations,
  setRegulations,
  onRefreshLogs,
}: AdminStructureTabProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [configTarget, setConfigTarget] = useState<ConfigKey>('branches');
  const [cfgName, setCfgName] = useState('');
  const [cfgCode, setCfgCode] = useState('');
  const [cfgDesc, setCfgDesc] = useState('');
  const [search, setSearch] = useState('');

  const [editing, setEditing] = useState<{ key: ConfigKey; id: string; name: string; code: string; description: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ key: ConfigKey; id: string } | null>(null);

  const getSetter = (key: ConfigKey) => {
    if (key === 'branches') return setBranches;
    if (key === 'academicYears') return setAcademicYears;
    if (key === 'semesters') return setSemesters;
    return setRegulations;
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !cfgName.trim() || !cfgCode.trim()) return;
    try {
      const payload = {
        name: cfgName.trim().slice(0, 120),
        code: cfgCode.trim().toUpperCase().slice(0, 40),
        description: cfgDesc.trim().slice(0, 500),
        isActive: true,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const ref = await addDoc(collection(db, configTarget), payload);
      const item: AcademicConfigItem = { id: ref.id, ...payload, createdAt: undefined, updatedAt: undefined };
      getSetter(configTarget)((prev) => [...prev, item]);
      setCfgName('');
      setCfgCode('');
      setCfgDesc('');
      await recordActivityLog(user.uid, 'admin', `Added ${LABELS[configTarget]}`, `${item.name} (${item.code})`);
      await onRefreshLogs();
      showToast(`${item.name} added to ${LABELS[configTarget]}.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, configTarget);
    }
  };

  const handleSaveEdit = async () => {
    if (!user || !editing || !editing.name.trim() || !editing.code.trim()) return;
    const { key, id, name, code, description } = editing;
    try {
      const cleanName = name.trim().slice(0, 120);
      const cleanCode = code.trim().toUpperCase().slice(0, 40);
      const cleanDesc = description.trim().slice(0, 500);
      await updateDoc(doc(db, key, id), {
        name: cleanName,
        code: cleanCode,
        description: cleanDesc,
        updatedAt: serverTimestamp(),
      });
      getSetter(key)((prev) =>
        prev.map((x) => (x.id === id ? { ...x, name: cleanName, code: cleanCode, description: cleanDesc } : x))
      );
      await recordActivityLog(user.uid, 'admin', `Updated ${LABELS[key]}`, `${cleanName} (${cleanCode})`);
      await onRefreshLogs();
      setEditing(null);
      showToast('Configuration updated.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${key}/${id}`);
    }
  };

  const handleToggleActive = async (key: ConfigKey, item: AcademicConfigItem) => {
    if (!user) return;
    const nextActive = !item.isActive;
    try {
      await updateDoc(doc(db, key, item.id), {
        isActive: nextActive,
        updatedAt: serverTimestamp(),
      });
      getSetter(key)((prev) => prev.map((x) => (x.id === item.id ? { ...x, isActive: nextActive } : x)));
      await recordActivityLog(
        user.uid,
        'admin',
        nextActive ? `Activated ${LABELS[key]}` : `Deactivated ${LABELS[key]}`,
        `${item.name} (${item.code})`
      );
      await onRefreshLogs();
      showToast(`${item.name} marked ${nextActive ? 'active' : 'inactive'}.`, 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${key}/${item.id}`);
    }
  };

  const handleDelete = async (key: ConfigKey, item: AcademicConfigItem) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, key, item.id));
      getSetter(key)((prev) => prev.filter((x) => x.id !== item.id));
      setConfirmDelete(null);
      await recordActivityLog(user.uid, 'admin', `Deleted ${LABELS[key]}`, `${item.name} (${item.code})`);
      await onRefreshLogs();
      showToast(`${item.name} deleted.`, 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `${key}/${item.id}`);
    }
  };

  const q = search.trim().toLowerCase();
  const groups: { key: ConfigKey; list: AcademicConfigItem[] }[] = [
    { key: 'branches', list: branches },
    { key: 'academicYears', list: academicYears },
    { key: 'semesters', list: semesters },
    { key: 'regulations', list: regulations },
  ];

  return (
    <div className="space-y-5">
      <Card>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display text-base font-bold">Add Academic Structure Item</h2>
            <p className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65">
              Configure official branches, academic years, semesters, and regulations for AITS Tirupati.
            </p>
          </div>
          <div className="relative w-full sm:w-60">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-45" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter structure..."
              className={`${inputCls} pl-9`}
            />
          </div>
        </div>
        <form onSubmit={handleAdd} className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <select
            value={configTarget}
            onChange={(e) => setConfigTarget(e.target.value as ConfigKey)}
            className={inputCls}
          >
            <option value="branches">Branch</option>
            <option value="academicYears">Academic Year</option>
            <option value="semesters">Semester</option>
            <option value="regulations">Regulation</option>
          </select>
          <input
            required
            placeholder="Display Name (e.g. CSE)"
            value={cfgName}
            onChange={(e) => setCfgName(e.target.value)}
            className={inputCls}
          />
          <input
            required
            placeholder="Code (e.g. R23)"
            value={cfgCode}
            onChange={(e) => setCfgCode(e.target.value)}
            className={inputCls}
          />
          <input
            placeholder="Short description (optional)"
            value={cfgDesc}
            onChange={(e) => setCfgDesc(e.target.value)}
            className={inputCls}
          />
          <button type="submit" className={btnPrimaryCls}>
            <Plus className="w-4 h-4" />
            Add Item
          </button>
        </form>
      </Card>

      <div className="grid md:grid-cols-2 gap-4">
        {groups.map(({ key, list }) => {
          const filteredList = q
            ? list.filter((item) =>
                `${item.name} ${item.code} ${item.description || ''}`.toLowerCase().includes(q)
              )
            : list;

          return (
            <Card key={key}>
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-display text-sm font-bold">{LABELS[key]}</h3>
                <span className="text-xs font-mono opacity-60 tabular-nums">{filteredList.length}</span>
              </div>
              {filteredList.length === 0 ? (
                <p className="text-xs opacity-60 py-4 text-center">
                  {q ? 'No matches for this filter.' : `No ${LABELS[key].toLowerCase()} configured yet.`}
                </p>
              ) : (
                <div className="divide-y divide-[#142C2B]/8 dark:divide-[#E3EAE3]/10">
                  {filteredList.map((item) => {
                    const isEditing = editing?.key === key && editing.id === item.id;
                    const isConfirming = confirmDelete?.key === key && confirmDelete.id === item.id;

                    if (isEditing && editing) {
                      return (
                        <div key={item.id} className="py-2.5 space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              value={editing.name}
                              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                              className={inputCls}
                              placeholder="Name"
                            />
                            <input
                              value={editing.code}
                              onChange={(e) => setEditing({ ...editing, code: e.target.value })}
                              className={inputCls}
                              placeholder="Code"
                            />
                          </div>
                          <input
                            value={editing.description}
                            onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                            className={inputCls}
                            placeholder="Description (optional)"
                          />
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleSaveEdit()}
                              className="px-2.5 py-1 rounded-lg bg-[#287C68] text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditing(null)}
                              className="px-2.5 py-1 rounded-lg border border-[#142C2B]/15 text-xs cursor-pointer inline-flex items-center gap-1"
                            >
                              <X className="w-3.5 h-3.5" />
                              Cancel
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div key={item.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                        <div className="min-w-0">
                          <div className="font-medium truncate">
                            {item.name}{' '}
                            <span className="font-mono text-xs opacity-60">({item.code})</span>
                          </div>
                          {item.description && (
                            <div className="text-[11px] opacity-60 truncate">{item.description}</div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleToggleActive(key, item)}
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                              item.isActive
                                ? 'bg-[#287C68]/12 text-[#206655] dark:bg-[#287C68]/25 dark:text-[#9BE0CC]'
                                : 'bg-[#142C2B]/10 text-[#263A35]/65 dark:bg-white/10 dark:text-[#E3EAE3]/60'
                            }`}
                          >
                            {item.isActive ? 'Active' : 'Inactive'}
                          </button>
                          <button
                            type="button"
                            aria-label={`Edit ${item.name}`}
                            onClick={() =>
                              setEditing({
                                key,
                                id: item.id,
                                name: item.name,
                                code: item.code,
                                description: item.description || '',
                              })
                            }
                            className="p-1.5 rounded hover:bg-[#E3EAE3] dark:hover:bg-white/10 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {isConfirming ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleDelete(key, item)}
                                className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-semibold cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(null)}
                                className="px-1.5 py-0.5 rounded border border-[#142C2B]/15 text-[10px] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              aria-label={`Delete ${item.name}`}
                              onClick={() => setConfirmDelete({ key, id: item.id })}
                              className="p-1.5 rounded text-red-600 hover:bg-red-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
