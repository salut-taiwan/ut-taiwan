import { describe, expect, test } from 'vitest';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import ProgramDetailPage from './page';
import { server } from '@/test/setup/msw';
import { url } from '@/test/msw/handlers';
import { setParams } from '@/test/utils/routerMock';
import { renderPage, screen } from '@/test/utils/renderWithProviders';
import * as fx from '@/test/fixtures';

const subject = (over = {}) => ({
  id: 's-1',
  code: 'MKDU4109',
  name: 'Bahasa Inggris',
  semester_hint: 1,
  sks: 3,
  subject_modules: [{ modules: fx.moduleSummary() }],
  ...over,
});

async function show({ program = { id: 'pr-1', code: 'S1SI', name: 'Sistem Informasi' }, subjects = [subject()] } = {}) {
  setParams({ programId: 'pr-1' });
  server.use(
    http.get(url('/catalog/programs/:id'), () =>
      program === null
        ? HttpResponse.json({ error: 'Tidak ditemukan' }, { status: 404 })
        : HttpResponse.json(program),
    ),
    http.get(url('/catalog/programs/:id/subjects'), () => HttpResponse.json(subjects)),
  );
  renderPage(<ProgramDetailPage />, { as: 'student' });
}

describe('a programme page', () => {
  test('it shows courses without purchase controls', async () => {
    await show();

    expect(await screen.findByRole('heading', { name: 'Sistem Informasi' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Tambah/i })).not.toBeInTheDocument();
    expect((await screen.findAllByText('MKDU4109')).length).toBeGreaterThan(0);
  });

  test('a programme that does not exist says so', async () => {
    await show({ program: null as never });

    expect(await screen.findByText('Program tidak ditemukan')).toBeInTheDocument();
  });

  test('a course without a book still displays its credits and name', async () => {
    await show({ subjects: [subject({ subject_modules: [], semester_hint: 2 })] });
    expect(await screen.findByText('Bahasa Inggris')).toBeVisible();
    expect(screen.getByText('1 mata kuliah di Semester 2')).toBeVisible();
    expect(screen.queryByText(/Belum ada data modul/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Tambah/i })).not.toBeInTheDocument();
  });

  test('the student can compare semesters and see all courses', async () => {
    await show({ subjects: [subject(), subject({ id: 's-2', code: 'FSAB4101', name: 'Bisnis', semester_hint: 2 })] });
    await userEvent.click(await screen.findByRole('button', { name: /Semester 2/ }));
    expect(screen.getByText('Bisnis')).toBeVisible();
    expect(screen.queryByText('Bahasa Inggris')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Semua Mata Kuliah' }));
    expect(screen.getByText('Bahasa Inggris')).toBeVisible();
    expect(screen.getByText('Bisnis')).toBeVisible();
  });
});
