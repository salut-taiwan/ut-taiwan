'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import type { ProductDTO } from '@/types';
import ProductDetail from '@/components/toko/ProductDetail';

export default function ProductView({ id }: { id: string }) {
  const [product, setProduct] = useState<ProductDTO | null>();
  useEffect(() => {
    let current = true;
    api.products.get(encodeURIComponent(id))
      .then(item => { if (current) setProduct(item); })
      .catch(() => { if (current) setProduct(null); });
    return () => { current = false; };
  }, [id]);
  if (product === undefined) return <p role="status">Memuat produk…</p>;
  if (!product) return <p>Produk tidak tersedia. <Link className="underline" href="/toko">Kembali ke Toko</Link></p>;
  return <ProductDetail product={product} />;
}
