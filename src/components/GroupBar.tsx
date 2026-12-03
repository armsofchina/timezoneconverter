import { ArrowDown, ArrowUp, Check, FolderPlus, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { FAVORITES_ID } from '../lib/types';
import { addGroup, deleteGroup, moveGroup, renameGroup, setActiveGroup, useApp } from '../state/store';
import { Sheet } from './Sheet';
import { Button, Chip, IconButton, cx } from './ui';

/** Horizontal group switcher with a sheet for creating / editing groups. */
export function GroupBar({ className }: { className?: string }) {
  const groups = useApp((s) => s.groups);
  const active = useApp((s) => s.activeGroupId);
  const [manage, setManage] = useState(false);

  return (
    <>
      <div className={cx('-mx-4 flex gap-2 overflow-x-auto px-4 py-1 no-scrollbar', className)} role="tablist" aria-label="City groups">
        {groups.map((g) => (
          <Chip key={g.id} active={g.id === active} onClick={() => setActiveGroup(g.id)}>
            {g.id === FAVORITES_ID && <Star size={14} className={g.id === active ? 'fill-current' : 'text-amber-500'} aria-hidden />}
            {g.name}
            <span className={cx('tnum text-xs', g.id === active ? 'opacity-70' : 'text-muted')}>{g.places.length}</span>
          </Chip>
        ))}
        <Chip onClick={() => setManage(true)} title="Create and edit groups">
          <Pencil size={14} aria-hidden /> Groups
        </Chip>
      </div>
      <GroupManager open={manage} onClose={() => setManage(false)} />
    </>
  );
}

function GroupManager({ open, onClose }: { open: boolean; onClose: () => void }) {
  const groups = useApp((s) => s.groups);
  const active = useApp((s) => s.activeGroupId);
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const create = () => {
    if (!newName.trim()) return;
    addGroup(newName);
    setNewName('');
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title="City Groups">
      <p className="mb-3 text-sm text-muted">
        Groups are saved on this device. Switch between them instantly from any screen; the last group you used opens next time.
      </p>
      <ul className="divide-y divide-sep overflow-hidden rounded-2xl bg-card">
        {groups.map((g, i) => {
          const isFav = g.id === FAVORITES_ID;
          return (
            <li key={g.id} className="flex min-h-14 items-center gap-1 pl-3 pr-1">
              {editing === g.id ? (
                <form
                  className="flex flex-1 items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    renameGroup(g.id, draft);
                    setEditing(null);
                  }}
                >
                  <input
                    autoFocus
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    maxLength={60}
                    aria-label="Group name"
                    className="min-h-10 min-w-0 flex-1 rounded-lg bg-fill px-2 text-[16px] outline-none"
                  />
                  <IconButton label="Save name" type="submit">
                    <Check size={20} />
                  </IconButton>
                </form>
              ) : (
                <>
                  <button
                    type="button"
                    className="min-w-0 flex-1 py-2 text-left"
                    onClick={() => {
                      setActiveGroup(g.id);
                      onClose();
                    }}
                  >
                    <span className="flex items-center gap-1.5 font-medium">
                      {isFav && <Star size={15} className="text-amber-500" aria-hidden />}
                      <span className="truncate">{g.name}</span>
                      {g.id === active && <span className="text-xs font-semibold text-accent">Active</span>}
                    </span>
                    <span className="block text-[13px] text-muted">
                      {g.places.length} {g.places.length === 1 ? 'city' : 'cities'}
                      {isFav && ' · star cities to add them'}
                    </span>
                  </button>
                  {!isFav && (
                    <IconButton
                      label={`Rename ${g.name}`}
                      onClick={() => {
                        setDraft(g.name);
                        setEditing(g.id);
                      }}
                    >
                      <Pencil size={18} />
                    </IconButton>
                  )}
                  <IconButton label={`Move ${g.name} up`} disabled={i === 0} onClick={() => moveGroup(g.id, -1)}>
                    <ArrowUp size={18} />
                  </IconButton>
                  <IconButton label={`Move ${g.name} down`} disabled={i === groups.length - 1} onClick={() => moveGroup(g.id, 1)}>
                    <ArrowDown size={18} />
                  </IconButton>
                  {!isFav &&
                    (confirmDelete === g.id ? (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => {
                          deleteGroup(g.id);
                          setConfirmDelete(null);
                        }}
                      >
                        Delete
                      </Button>
                    ) : (
                      <IconButton label={`Delete ${g.name}`} className="text-danger" onClick={() => setConfirmDelete(g.id)}>
                        <Trash2 size={18} />
                      </IconButton>
                    ))}
                </>
              )}
            </li>
          );
        })}
      </ul>

      <form
        className="mt-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          create();
        }}
      >
        <label className="flex min-h-11 flex-1 items-center gap-2 rounded-xl bg-card px-3">
          <FolderPlus size={18} className="text-muted" aria-hidden />
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New group name, e.g. Clients"
            aria-label="New group name"
            maxLength={60}
            className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-faint"
          />
        </label>
        <Button variant="primary" type="submit" disabled={!newName.trim()}>
          <Plus size={18} /> Create
        </Button>
      </form>
    </Sheet>
  );
}
