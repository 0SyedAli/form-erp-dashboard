import mongoose from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StockBalance, StockLocation, StockMovement, StockTransfer } from '../../models/index.js';
import { InventoryService } from './inventory.service.js';

afterEach(() => vi.restoreAllMocks());

function mockDashboardQueries(branchIdObj: mongoose.Types.ObjectId) {
  const balanceSpy = vi.spyOn(StockBalance, 'aggregate').mockResolvedValue([
    {
      totals: [
        {
          totalStockUnits: 25,
          reservedUnits: 3,
          availableUnits: 22,
          salableUnits: 23,
          damagedStockUnits: 2,
          lowStockSKUs: 1,
          outOfStockSKUs: 1,
          estimatedRetailValuePaisa: 50000000, // PKR 500,000
          totalCostValuePaisa: 35000000, // PKR 350,000
          valuedUnitsCount: 25,
          unvaluedUnitsCount: 0,
        },
      ],
      byBranch: [
        {
          _id: branchIdObj.toString(),
          branchCode: 'MAIN',
          branchName: 'Main Branch',
          totalUnits: 25,
          availableUnits: 22,
        },
      ],
      byLocation: [
        {
          _id: new mongoose.Types.ObjectId().toString(),
          branchCode: 'Sales Floor',
          branchName: 'Sales Floor',
          locationType: 'SALES_FLOOR',
          totalUnits: 23,
          availableUnits: 22,
        },
      ],
      byBrand: [
        { _id: 'MoltyFoam', brandName: 'MoltyFoam', totalUnits: 25 },
      ],
      lowStockItems: [
        {
          id: 'bal-1',
          sku: 'MOLT-001',
          productName: 'Molty Sleep',
          brandName: 'MoltyFoam',
          sizeLabel: '78x72',
          thicknessLabel: '6"',
          branchName: 'Main Branch',
          locationName: 'Sales Floor',
          onHand: 1,
          available: 1,
          reorderLevel: 3,
          deficit: 2,
          status: 'LOW_STOCK',
        },
      ],
    },
  ] as never);

  vi.spyOn(StockLocation, 'countDocuments').mockResolvedValue(2 as never);
  vi.spyOn(StockTransfer, 'countDocuments').mockResolvedValue(1 as never);
  vi.spyOn(StockTransfer, 'find').mockReturnValue({
    select: () => ({
      lean: async () => [{ items: [{ quantity: 4 }] }],
    }),
  } as never);
  vi.spyOn(StockMovement, 'aggregate').mockResolvedValue([{ totalUnits: 16, entries: 2 }] as never);
  vi.spyOn(StockMovement, 'find').mockReturnValue({
    populate: () => ({
      populate: () => ({
        sort: () => ({
          limit: () => ({
            lean: async () => [
              {
                _id: new mongoose.Types.ObjectId(),
                movementNumber: 'MOV-POS-001',
                sku: 'MOLT-001',
                movementType: 'SALE_DEDUCTION',
                quantityDifference: -2,
                previousBalance: 3,
                newBalance: 1,
                referenceType: 'SALES_INVOICE',
                referenceId: 'INV-001',
                reason: 'POS sale',
                performedBy: 'cashier',
                branchId: { name: 'Main Branch', code: 'MAIN' },
                stockLocationId: { name: 'Sales Floor' },
                timestamp: new Date('2026-12-03T10:00:00Z'),
              },
            ],
          }),
        }),
      }),
    }),
  } as never);

  return { balanceSpy };
}

describe('InventoryService.getInventoryDashboard', () => {
  it('returns cost valuation, retail value, branch chart, alerts, and movements for SUPER_ADMIN', async () => {
    const branchIdObj = new mongoose.Types.ObjectId();
    mockDashboardQueries(branchIdObj);

    const data = await InventoryService.getInventoryDashboard(
      {},
      { accountId: 'admin', loginId: 'admin', role: 'SUPER_ADMIN' }
    );

    expect(data.scope).toBe('ALL_BRANCHES');
    expect(data.distributionGranularity).toBe('BRANCH');
    expect(data.totalStockUnits).toBe(25);
    expect(data.availableUnits).toBe(22);
    expect(data.damagedStockUnits).toBe(2);
    expect(data.estimatedRetailValue).toBe(500000);
    expect(data.valuation).toEqual({
      isValuationAvailable: true,
      totalValue: 350000,
      hasUnvaluedItems: false,
      unvaluedUnitsCount: 0,
    });
    expect(data.stockReceivedThisMonth).toBe(16);
    expect(data.recentMovements[0]).toMatchObject({
      sku: 'MOLT-001',
      quantityDifference: -2,
      referenceId: 'INV-001',
    });
  });

  it('locks BRANCH users to their session branchId and hides purchase cost valuation', async () => {
    const ownBranchId = new mongoose.Types.ObjectId();
    const otherBranchId = new mongoose.Types.ObjectId();
    const { balanceSpy } = mockDashboardQueries(ownBranchId);

    const data = await InventoryService.getInventoryDashboard(
      { branchId: otherBranchId.toString() },
      { accountId: 'br1', loginId: 'branch1', role: 'BRANCH', branchId: ownBranchId.toString() }
    );

    expect(balanceSpy).toHaveBeenCalledWith(
      expect.arrayContaining([{ $match: { branchId: ownBranchId } }])
    );
    expect(data.scope).toBe('BRANCH');
    expect(data.distributionGranularity).toBe('LOCATION');
    expect(data.valuation).toBeNull();
    expect(data.estimatedRetailValue).toBe(500000);
  });

  it('rejects BRANCH accounts without branchId with 403 UNBOUND_BRANCH', async () => {
    await expect(
      InventoryService.getInventoryDashboard({}, { accountId: 'br1', loginId: 'branch1', role: 'BRANCH' })
    ).rejects.toMatchObject({ statusCode: 403, code: 'UNBOUND_BRANCH' });
  });
});
