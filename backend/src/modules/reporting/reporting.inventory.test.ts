import mongoose from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StockBalance, StockMovement, StockTransfer } from '../../models/index.js';
import { ReportingController } from './reporting.controller.js';
import { ReportingService } from './reporting.service.js';

afterEach(() => vi.restoreAllMocks());

function createMockRes() {
  const res: Record<string, unknown> = {};
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  return res as unknown as { status: ReturnType<typeof vi.fn>; json: ReturnType<typeof vi.fn> };
}

describe('Inventory Reporting Endpoints (Role Scoping, Currency Conversion & Aggregation)', () => {
  it('converts variant purchasePrice and retailPrice from paisa to PKR in getInventoryValuation', async () => {
    const branchId = new mongoose.Types.ObjectId().toString();
    vi.spyOn(StockBalance, 'aggregate').mockResolvedValue([
      {
        summary: [
          {
            totalUnits: 3,
            totalValuationPaisa: 4500000, // 3 * 15,000 PKR (stored as 1,500,000 paisa)
            totalRetailValuePaisa: 6600000, // 3 * 22,000 PKR
            salableUnits: 2,
            salableValuationPaisa: 3000000,
            quarantinedUnits: 1,
            quarantinedValuationPaisa: 1500000,
            valuedUnits: 3,
            unvaluedUnits: 0,
            valuedSkusCount: 2,
            missingCostCount: 0,
            skusCount: ['SKU-001'],
          },
        ],
        byBranch: [
          {
            _id: branchId,
            branchName: 'Main Branch',
            branchCode: 'MAIN',
            shopNumber: '12',
            units: 3,
            valuationPaisa: 4500000,
            retailValuePaisa: 6600000,
            skus: ['SKU-001'],
            missingCostCount: 0,
          },
        ],
        items: [
          {
            id: 'bal-1',
            sku: 'SKU-001',
            branchId,
            branchName: 'Main Branch',
            branchCode: 'MAIN',
            locationName: 'Sales Floor',
            locationType: 'SALES_FLOOR',
            productName: 'Molty Sleep',
            brandName: 'MoltyFoam',
            sizeLabel: '78x72',
            thicknessLabel: '6"',
            onHand: 2,
            reserved: 0,
            available: 2,
            unitCostPaisa: 1500000,
            retailPricePaisa: 2200000,
            hasCost: true,
            totalValuePaisa: 3000000,
            totalRetailValuePaisa: 4400000,
          },
        ],
        filteredTotal: [{ count: 1 }],
      },
    ] as never);

    const result = await ReportingService.getInventoryValuation({ branchId, page: 1, limit: 20 });

    expect(result.totalValuation).toBe(45000);
    expect(result.totalRetailValue).toBe(66000);
    expect(result.salableValuation).toBe(30000);
    expect(result.quarantinedValuation).toBe(15000);
    expect(result.byBranch[0]).toMatchObject({ branchName: 'Main Branch', valuation: 45000, retailValue: 66000 });
    expect(result.items[0]).toMatchObject({ sku: 'SKU-001', unitCost: 15000, totalValue: 30000, totalRetailValue: 44000 });
  });

  it('returns summary retail value and branch metrics in getInventorySummary', async () => {
    const branchId = new mongoose.Types.ObjectId();
    vi.spyOn(StockBalance, 'aggregate').mockResolvedValue([
      {
        totals: [
          {
            totalOnHand: 10,
            totalReserved: 2,
            totalAvailable: 8,
            salableUnits: 9,
            quarantinedUnits: 1,
            estimatedRetailValuePaisa: 25000000, // 250,000 PKR
            skus: ['SKU-A', 'SKU-B'],
            outOfStockCount: 1,
            lowStockCount: 1,
            notConfiguredCount: 0,
          },
        ],
        byBranch: [
          {
            branchId,
            branchName: 'Dura Branch',
            branchCode: '312',
            shopNumber: '312',
            onHand: 10,
            reserved: 2,
            available: 8,
            skuCount: 2,
            estimatedRetailValuePaisa: 25000000,
            outOfStockCount: 1,
            lowStockCount: 1,
          },
        ],
      },
    ] as never);
    vi.spyOn(StockTransfer, 'find').mockReturnValue({
      select: () => ({
        lean: async () => [{ items: [{ quantity: 4 }] }],
      }),
    } as never);

    const summary = await ReportingService.getInventorySummary({ branchId: branchId.toString(), preset: 'thisMonth', page: 1, limit: 20 });

    expect(summary.totalOnHand).toBe(10);
    expect(summary.totalAvailable).toBe(8);
    expect(summary.estimatedRetailValue).toBe(250000);
    expect(summary.inTransitTransfersCount).toBe(1);
    expect(summary.inTransitUnits).toBe(4);
    expect(summary.outOfStockCount).toBe(1);
  });

  it('rejects branch users from getInventoryValuation with 403', async () => {
    const res = createMockRes();
    await ReportingController.getInventoryValuation(
      {
        account: { _id: new mongoose.Types.ObjectId(), role: 'BRANCH', branchId: new mongoose.Types.ObjectId(), permissions: { reports: true } },
        query: {},
      } as never,
      res as never
    );

    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('forces branchId from session context on getInventoryLowStock and getInventoryMovements for BRANCH users', async () => {
    const ownBranchId = new mongoose.Types.ObjectId().toString();
    const otherBranchId = new mongoose.Types.ObjectId().toString();

    const lowStockSpy = vi.spyOn(ReportingService, 'getInventoryLowStock').mockResolvedValue({ lowStockCount: 0, items: [] });
    const movementsSpy = vi.spyOn(ReportingService, 'getInventoryMovements').mockResolvedValue({ movements: [], pagination: { page: 1, limit: 20, totalCount: 0, totalPages: 1 } });

    const branchReqBase = {
      account: { _id: new mongoose.Types.ObjectId(), role: 'BRANCH', branchId: ownBranchId, permissions: { viewStock: true } },
      query: { branchId: otherBranchId },
    };

    const res1 = createMockRes();
    await ReportingController.getInventoryLowStock(branchReqBase as never, res1 as never);
    expect(lowStockSpy).toHaveBeenCalledWith(expect.objectContaining({ branchId: ownBranchId }));

    const res2 = createMockRes();
    await ReportingController.getInventoryMovements(branchReqBase as never, res2 as never);
    expect(movementsSpy).toHaveBeenCalledWith(expect.objectContaining({ branchId: ownBranchId }));

    lowStockSpy.mockRestore();
    movementsSpy.mockRestore();

    // Verify ReportingService.getInventoryMovements aggregates turnover velocity cleanly
    vi.spyOn(StockMovement, 'find').mockReturnValue({
      populate: () => ({
        populate: () => ({
          sort: () => ({
            skip: () => ({
              limit: () => ({
                lean: async () => [],
              }),
            }),
          }),
        }),
      }),
    } as never);
    vi.spyOn(StockMovement, 'countDocuments').mockResolvedValue(0 as never);
    vi.spyOn(StockMovement, 'aggregate').mockResolvedValue([
      {
        summary: [{ uniqueSkusMoved: 1, totalTransactions: 4, totalUnitsIn: 10, totalUnitsOut: 3, totalSalesUnits: 3, totalQuantityMoved: 13 }],
        topMoving: [{ sku: 'SKU-FAST', productName: 'Fast Mattress', brandName: 'Molty', sizeLabel: '78x36', thicknessLabel: '6"', movementCount: 4, unitsIn: 10, unitsOut: 3, salesUnits: 3, transferUnits: 0, totalQuantityMoved: 13, netChange: 7 }],
        topMovingTotal: [{ count: 1 }],
      },
    ] as never);

    const movResult = await ReportingService.getInventoryMovements({ branchId: ownBranchId, preset: 'thisMonth', page: 1, limit: 20 });
    expect(movResult.summary.totalSalesUnits).toBe(3);
    expect(movResult.topMovingSkus[0].sku).toBe('SKU-FAST');
  });
});
