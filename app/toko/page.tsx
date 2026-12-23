import Shop from './Shop';

export const metadata = { title: 'Toko UT Taiwan' };

export default async function TokoPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; page?: string }>;
}) {
  const { category, page: pageRaw } = await searchParams;
  const parsedPage = Number.parseInt(pageRaw ?? '1', 10);
  const page = Number.isInteger(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
  return <Shop key={JSON.stringify([category, page])} category={category} page={page} />;
}
