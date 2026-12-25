import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Gallery } from './_components/gallery';

export const metadata: Metadata = { title: 'Components', robots: 'noindex' };

/** Every component in every state. Only for development. */
export default function ComponentsPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <Gallery />;
}
