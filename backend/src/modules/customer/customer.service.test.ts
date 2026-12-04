import mongoose from 'mongoose';
import { afterEach, expect, it, vi } from 'vitest';
import { Customer, SalesInvoice } from '../../models/index.js';
import { CustomerService } from './customer.service.js';

afterEach(() => vi.restoreAllMocks());

it('returns netTotal/totalAmount/netAmount from SalesInvoice.total for outstanding invoices', async () => {
  const customerId = new mongoose.Types.ObjectId();
  const branchId = new mongoose.Types.ObjectId();
  const invoiceId = new mongoose.Types.ObjectId();

  vi.spyOn(Customer, 'findById').mockReturnValue({
    lean: async () => ({
      _id: customerId,
      name: 'Walk-in Customer',
      phone: '03001234567',
      customerType: 'WALK_IN',
      creditLimit: 50000,
      branchId,
    }),
  } as never);

  const leanInvoices = [
    {
      _id: invoiceId,
      invoiceNumber: 'INV-20261126-0010',
      createdAt: new Date('2026-11-26T10:00:00Z'),
      dueDate: new Date('2026-12-26T10:00:00Z'),
      saleType: 'WALK_IN',
      total: 12320,
      paidAmount: 5000,
      balanceDue: 7320,
      branchId: { _id: branchId, name: 'Main Branch', code: 'MAIN' },
    },
  ];

  const invoiceQuery = vi.spyOn(SalesInvoice, 'find').mockReturnValue({
    populate: () => ({
      sort: () => ({
        lean: async () => leanInvoices,
      }),
    }),
  } as never);

  const result = await CustomerService.getCustomerOutstanding(
    customerId.toString(),
    { accountId: 'admin', loginId: 'admin', role: 'SUPER_ADMIN', branchId: branchId.toString() },
    branchId.toString()
  );

  expect(invoiceQuery).toHaveBeenCalledWith({
    customerId,
    balanceDue: { $gt: 0 },
    branchId,
  });
  expect(result.totalOutstanding).toBe(7320);
  expect(result.invoices).toEqual([
    expect.objectContaining({
      id: invoiceId.toString(),
      invoiceNumber: 'INV-20261126-0010',
      total: 12320,
      totalAmount: 12320,
      netAmount: 12320,
      paidAmount: 5000,
      balanceDue: 7320,
    }),
  ]);
});
