'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { ProgramDTO, SubjectDTO } from '@/types';
import Link from 'next/link';
import { cn } from '@/lib/utils';

const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8];

export default function ProgramDetailPage() {
  const { programId } = useParams<{ programId: string }>();
  const [program, setProgram] = useState<ProgramDTO | null>(null);
  const [subjects, setSubjects] = useState<SubjectDTO[]>([]);
  const [activeTab, setActiveTab] = useState<'semester' | 'all'>('semester');
  const [activeSemester, setActiveSemester] = useState(1);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    Promise.all([
      api.catalog.getProgram(programId),
      api.catalog.getSubjects(programId),
    ]).then(([prog, subs]) => {
      setProgram(prog);
      setSubjects(subs);
      const first = SEMESTERS.find(sem => subs.some(s => s.semester_hint === sem));
      if (first) setActiveSemester(first);
      else setActiveTab('all');
    }).catch(() => {
      // Leave `program` null so the "not found" branch renders. Without this
      // a 404 or a network blip is an unhandled rejection.
    }).finally(() => setLoading(false));
  }, [programId]);

  if (loading) return (
    <div className="space-y-3">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="h-14 rounded-2xl skeleton" />
      ))}
    </div>
  );
  if (!program) return <div className="text-center py-16 text-red-500">Program tidak ditemukan</div>;

  const semesterSubjects = subjects.filter(s => s.semester_hint === activeSemester);
  const displaySubjects = activeTab === 'semester' ? semesterSubjects : subjects;

  return (
    <div>
      <div className="mb-6">
        <Link href="/program" className="inline-flex items-center gap-1 text-sm text-indigo-600 hover:text-indigo-700 transition-colors duration-150 mb-3">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
          </svg>
          Semua Program Studi
        </Link>
        <h1 className="text-2xl font-bold text-[var(--foreground)]">{program.name}</h1>
        <p className="text-[var(--text-body)] text-sm mt-1">
          {program.faculties?.name} &bull; {program.level} &bull; {program.total_sks} SKS
        </p>
      </div>

      <p className="mb-5 text-sm text-[var(--text-body)]">
        Gunakan daftar ini untuk merencanakan mata kuliah. Cocokkan pilihan Anda dengan
        {' '}<a href="https://www.ut.ac.id/katalog/" target="_blank" rel="noopener noreferrer" className="font-semibold underline">Katalog Kurikulum UT</a> yang berlaku untuk angkatan Anda.
      </p>
      <div className="flex gap-2 mb-6 border-b border-[var(--border)]">
        <button
          onClick={() => setActiveTab('semester')}
          className={cn(
            'pb-3 px-1 text-sm font-medium border-b-2 transition-[color,border-color] duration-150',
            activeTab === 'semester' ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--foreground)]'
          )}
        >
          Per Semester
        </button>
        <button
          onClick={() => setActiveTab('all')}
          className={cn(
            'pb-3 px-1 text-sm font-medium border-b-2 transition-[color,border-color] duration-150',
            activeTab === 'all' ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--foreground)]'
          )}
        >
          Semua Mata Kuliah
        </button>
      </div>

      {activeTab === 'semester' && (
        <>
          {/* Semester pills */}
          <div className="flex flex-wrap gap-2 mb-6">
            {SEMESTERS.map(sem => {
              const count = subjects.filter(s => s.semester_hint === sem).length;
              return (
                <button
                  key={sem}
                  onClick={() => setActiveSemester(sem)}
                  disabled={count === 0}
                  className={cn(
                    'px-4 py-2 rounded-full text-sm font-medium transition-[background-color,border-color,color,box-shadow] duration-150 disabled:opacity-30 disabled:cursor-not-allowed',
                    activeSemester === sem
                      ? 'bg-indigo-600 text-white shadow-[var(--shadow-sm)]'
                      : 'bg-[var(--surface)] border border-[var(--border-default)] text-[var(--text-body)] hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700'
                  )}
                >
                  Semester {sem}
                  {count > 0 && <span className="ml-1.5 text-xs opacity-70">({count})</span>}
                </button>
              );
            })}
          </div>

          {semesterSubjects.length > 0 && (
            <div className="flex items-center justify-between mb-4">
              <p className="text-sm text-[var(--text-body)]">{semesterSubjects.length} mata kuliah di Semester {activeSemester}</p>
              <span className="text-sm font-semibold">{semesterSubjects.reduce((sum, s) => sum + (s.sks ?? 0), 0)} SKS</span>
            </div>
          )}
        </>
      )}

      {/* Subject list */}
      <div className="space-y-3">
        {displaySubjects.length === 0 ? (
          <div className="text-center py-12 text-[var(--text-muted)]">Belum ada data mata kuliah untuk semester ini</div>
        ) : (
          displaySubjects.map(subject => (
            <SubjectCard key={subject.id} subject={subject} showSemester={activeTab === 'all'} />
          ))
        )}
      </div>
    </div>
  );
}

function SubjectCard({ subject, showSemester }: { subject: SubjectDTO; showSemester: boolean }) {
  return (
    <article className="flex items-start justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] px-5 py-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-mono text-xs font-semibold tracking-wide text-[var(--text-body)]">{subject.code}</span>
          {showSemester && subject.semester_hint && <span className="text-xs text-[var(--text-muted)]">Semester {subject.semester_hint}</span>}
        </div>
        <h2 className="mt-1 font-medium text-[var(--foreground)]">{subject.name}</h2>
        {subject.notes && <p className="mt-1 text-sm text-[var(--text-body)]">{subject.notes}</p>}
      </div>
      <span className="shrink-0 rounded-lg bg-[var(--surface-sunken)] px-3 py-1 text-sm font-semibold">{subject.sks} SKS</span>
    </article>
  );
}
