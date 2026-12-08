// Sends an order's receipt / invoice PDF (shared by api/account.ts and api/admin.ts).
import type { VercelResponse } from '@vercel/node';
import { buildReceiptPdf, getReceiptBusiness, getReceiptOrder, receiptFileName } from './_receipt.js';

/** With `customerId`, only that customer's own order; otherwise any order (staff). */
export async function sendReceipt(res: VercelResponse, orderId: string, customerId?: string) {
  const order = await getReceiptOrder(orderId, customerId);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  const pdf = await buildReceiptPdf(order, await getReceiptBusiness());
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${receiptFileName(order)}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).send(Buffer.from(pdf));
}
