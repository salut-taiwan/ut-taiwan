import ProductView from './ProductView';

export default async function ProductPage({ params }: { params: Promise<{ productId: string }> }) {
  const { productId } = await params;
  return <ProductView key={productId} id={productId} />;
}
