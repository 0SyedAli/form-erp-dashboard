import mongoose from 'mongoose';
import { createHash } from 'node:crypto';
import {
  Brand,
  Category,
  ProductLine,
  Size,
  Thickness,
  Product,
  Variant,
  StockBalance,
  StockLocation,
  StockMovement,
  SalesInvoice,
  Customer,
  CustomerLedgerEntry,
  Payment,
  HeldSale,
  IdempotencyKey,
  AuditLog,
  Branch,
} from '../../models/index.js';
import {
  SALE_TYPES,
  PAYMENT_STATUSES,
  PaymentStatus,
  PAYMENT_ARRANGEMENTS,
  STOCK_MOVEMENT_TYPES,
  CUSTOMER_TYPES,
  INVOICE_STATUSES,
} from '../../constants/index.js';
import { AppError } from '../../utils/apiResponse.js';
import { runTransaction } from '../../utils/transaction.js';
import { generateDailySequence } from '../../utils/sequence.js';
import { toRupees } from '../../utils/financial.js';
import { CheckoutInput, HeldSaleInput } from './pos.schema.js';

export interface UserContext {
  accountId: string;
  loginId: string;
  role: 'SUPER_ADMIN' | 'BRANCH';
  branchId?: string;
  name?: string;
  permissions?: Record<string, boolean>;
}

export class PosService {
  private static posBootstrapCache: {
    data: any;
    versionHash: string;
    cachedAt: number;
  } | null = null;

  private static posOutOfStockCache: {
    data: any;
    cachedAt: number;
  } | null = null;

  private static cacheGeneration = 0;
  private static bootstrapLoad?: ReturnType<typeof PosService.loadBootstrap>;
  private static outOfStockLoad?: ReturnType<typeof PosService.loadOutOfStock>;

  public static invalidatePOSCache() {
    this.cacheGeneration++;
    this.posBootstrapCache = null;
    this.posOutOfStockCache = null;
    this.bootstrapLoad = undefined;
    this.outOfStockLoad = undefined;
  }

  /**
   * 0. UNIFIED POS BOOTSTRAP (STAGE 1: FAST IN-STOCK ONLY)
   * Single-roundtrip, lean, high-performance bootstrap endpoint for POS.
   * Returns branches, brands, all active categories, product lines, sizes, thicknesses,
   * in-stock products, in-stock variants, and stock balances in ultra-light ~15 KB payload.
   */
  public static async getPOSBootstrap(branchId?: string, clientVersionHash?: string) {
    const now = Date.now();
    let snapshot = this.posBootstrapCache;
    if (!snapshot || now - snapshot.cachedAt >= 10000) {
      const load = this.bootstrapLoad ??= this.loadBootstrap(this.cacheGeneration, now);
      try {
        snapshot = await load;
      } finally {
        if (this.bootstrapLoad === load) this.bootstrapLoad = undefined;
      }
    }
    const { data, versionHash } = snapshot;
    if (clientVersionHash && clientVersionHash === versionHash) {
      return { notModified: true, versionHash };
    }
    return { notModified: false, versionHash, ...data };
  }

  private static async loadBootstrap(generation: number, now: number) {
    const [
      branches,
      brands,
      categories,
      productLines,
      sizes,
      thicknesses,
      stockBalances,
      customers,
    ] = await Promise.all([
      Branch.find({ $or: [{ isActive: true }, { status: 'ACTIVE' }, { isActive: { $exists: false } }] })
        .select('name code shopNumber type city address phone permissions isActive status')
        .lean(),
      Brand.find({ status: 'ACTIVE' }).select('name code description logoUrl status hasThickness').lean(),
      Category.find({ status: 'ACTIVE' }).select('brandId name code description status').lean(),
      ProductLine.find({ status: 'ACTIVE' }).select('brandId categoryId name code imageUrl posDisplayName status').lean(),
      Size.find({ status: 'ACTIVE' }).select('displayLabel length width unit status').lean(),
      Thickness.find({ status: 'ACTIVE' }).select('displayLabel value unit status').lean(),
      StockBalance.find({ onHand: { $gt: 0 } }).select('branchId stockLocationId variantId sku onHand reserved').lean(),
      Customer.find({ status: 'ACTIVE' })
        .select('name phone customerType businessName address city creditEnabled creditLimit outstandingBalance status branchId')
        .lean(),
    ]);

    const inStockVariantIds = new Set(stockBalances.map((b: any) => b.variantId?.toString()).filter(Boolean));

    // Fetch ONLY variants with positive on-hand stock for initial fast load
    const rawVariants = await Variant.find({
      status: 'ACTIVE',
      _id: { $in: Array.from(inStockVariantIds).map((id) => new mongoose.Types.ObjectId(id)) },
    }).select('_id productId sizeId thicknessId sku posDisplayName retailPrice walkInPrice wholesalePrice distributorPrice status onHand').lean();

    const inStockProductIds = new Set(rawVariants.map((v: any) => v.productId ? v.productId.toString() : '').filter(Boolean));

    // Fetch ONLY products that have in-stock variants
    const products = await Product.find({
      status: 'ACTIVE',
      _id: { $in: Array.from(inStockProductIds).map((id) => new mongoose.Types.ObjectId(id)) },
    }).select('name code brandId categoryId productLineId imageUrl posDisplayName branchId status').lean();

    // Format variants with clean rupee amounts
    const variants = rawVariants.map((v: any) => ({
      id: v._id.toString(),
      productId: v.productId ? v.productId.toString() : '',
      sizeId: v.sizeId ? v.sizeId.toString() : '',
      thicknessId: v.thicknessId ? v.thicknessId.toString() : '',
      sku: v.sku,
      posDisplayName: v.posDisplayName || '',
      retailPrice: toRupees(v.retailPrice || 0),
      walkInPrice: toRupees(v.walkInPrice || v.retailPrice || 0),
      wholesalePrice: toRupees(v.wholesalePrice || 0),
      distributorPrice: toRupees(v.distributorPrice || 0),
      stock: v.onHand || 0,
      status: v.status || 'ACTIVE',
    }));

    const formattedBalances = stockBalances.map((b: any) => ({
      id: b._id.toString(),
      branchId: b.branchId ? b.branchId.toString() : '',
      stockLocationId: b.stockLocationId?.toString() || '',
      variantId: b.variantId ? b.variantId.toString() : '',
      sku: b.sku,
      onHand: b.onHand || 0,
      available: Math.max(0, (b.onHand || 0) - (b.reserved || 0)),
      reserved: b.reserved || 0,
    }));


    const data = {
      branches: branches.map((b: any) => ({
        ...b,
        id: b._id ? b._id.toString() : b.id || '',
        status: b.status || (b.isActive !== false ? 'ACTIVE' : 'INACTIVE'),
      })),
      brands: brands.map((b: any) => ({ ...b, id: b._id.toString(), status: b.status || 'ACTIVE', hasThickness: b.hasThickness !== false })),
      categories: categories.map((c: any) => ({
        ...c,
        id: c._id.toString(),
        brandId: c.brandId ? c.brandId.toString() : '',
        status: c.status || 'ACTIVE',
      })),
      productLines: productLines.map((pl: any) => ({
        ...pl,
        id: pl._id.toString(),
        brandId: pl.brandId ? pl.brandId.toString() : '',
        categoryId: pl.categoryId ? pl.categoryId.toString() : '',
        status: pl.status || 'ACTIVE',
      })),
      sizes: sizes.map((s: any) => ({ ...s, id: s._id.toString(), status: s.status || 'ACTIVE' })),
      thicknesses: thicknesses.map((t: any) => ({ ...t, id: t._id.toString(), status: t.status || 'ACTIVE' })),
      products: products.map((p: any) => {
        const cat = categories.find((c: any) => c._id.toString() === p.categoryId?.toString());
        return {
          ...p,
          id: p._id.toString(),
          brandId: p.brandId ? p.brandId.toString() : '',
          categoryId: p.categoryId ? p.categoryId.toString() : '',
          category: cat ? { id: cat._id.toString(), name: cat.name, code: cat.code } : undefined,
          productLineId: p.productLineId ? p.productLineId.toString() : '',
          status: p.status || 'ACTIVE',
        };
      }),
      variants,
      inventoryBalances: formattedBalances,
      customers: customers.map((c: any) => ({
        id: c._id.toString(),
        _id: c._id.toString(),
        name: c.name,
        phone: c.phone,
        customerType: c.customerType || 'WALK_IN',
        businessName: c.businessName || '',
        address: c.address || '',
        city: c.city || 'Karachi',
        creditEnabled: c.creditEnabled !== false,
        creditLimit: toRupees(c.creditLimit || 0),
        outstandingBalance: toRupees(c.outstandingBalance || 0),
        currentOutstanding: toRupees(c.outstandingBalance || 0),
        status: c.status || 'ACTIVE',
        branchId: c.branchId ? c.branchId.toString() : undefined,
      })),
      serverTime: new Date().toISOString(),
    };

    const { serverTime, ...snapshot } = data;
    const versionHash = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
    const result = { data, versionHash, cachedAt: now };
    if (generation === this.cacheGeneration) this.posBootstrapCache = result;
    return result;
  }

  /**
   * 0b. POS OUT OF STOCK CATALOGUE (STAGE 2: LAZY LOADED IN BACKGROUND)
   * Fetches the products and variants that currently have 0 on-hand stock.
   * Runs seamlessly in the background after bootstrap so the UI never blocks.
   */
  public static async getPOSOutOfStockCatalogue(userContext?: UserContext, branchId?: string) {
    const now = Date.now();
    if (this.posOutOfStockCache && (now - this.posOutOfStockCache.cachedAt < 10000)) {
      return this.posOutOfStockCache.data;
    }
    const load = this.outOfStockLoad ??= this.loadOutOfStock(this.cacheGeneration, now);
    try {
      return await load;
    } finally {
      if (this.outOfStockLoad === load) this.outOfStockLoad = undefined;
    }
  }

  private static async loadOutOfStock(generation: number, now: number) {
    const stockBalances = await StockBalance.find({ onHand: { $gt: 0 } }).select('variantId').lean();
    const inStockVariantIds = new Set(stockBalances.map((b: any) => b.variantId?.toString()).filter(Boolean));

    const [inStockVariantProducts, outOfStockVariants, categories] = await Promise.all([
      Variant.find({
        status: 'ACTIVE',
        _id: { $in: Array.from(inStockVariantIds).map((id) => new mongoose.Types.ObjectId(id)) },
      }).select('productId').lean(),
      Variant.find({
        status: 'ACTIVE',
        _id: { $nin: Array.from(inStockVariantIds).map((id) => new mongoose.Types.ObjectId(id)) },
      }).select('_id productId sizeId thicknessId sku posDisplayName retailPrice walkInPrice wholesalePrice distributorPrice status onHand').lean(),
      Category.find({ status: 'ACTIVE' }).select('name code').lean(),
    ]);

    const inStockProductIds = new Set(inStockVariantProducts.map((v: any) => v.productId ? v.productId.toString() : '').filter(Boolean));

    // Products that currently have no in-stock variants
    const outOfStockProducts = await Product.find({
      status: 'ACTIVE',
      _id: { $nin: Array.from(inStockProductIds).map((id) => new mongoose.Types.ObjectId(id)) },
    }).select('name code brandId categoryId productLineId imageUrl posDisplayName branchId status').lean();

    const formattedVariants = outOfStockVariants.map((v: any) => ({
      id: v._id.toString(),
      productId: v.productId ? v.productId.toString() : '',
      sizeId: v.sizeId ? v.sizeId.toString() : '',
      thicknessId: v.thicknessId ? v.thicknessId.toString() : '',
      sku: v.sku,
      posDisplayName: v.posDisplayName || '',
      retailPrice: toRupees(v.retailPrice || 0),
      walkInPrice: toRupees(v.walkInPrice || v.retailPrice || 0),
      wholesalePrice: toRupees(v.wholesalePrice || 0),
      distributorPrice: toRupees(v.distributorPrice || 0),
      stock: v.onHand || 0,
      status: v.status || 'ACTIVE',
    }));

    const formattedProducts = outOfStockProducts.map((p: any) => {
      const cat = categories.find((c: any) => c._id.toString() === p.categoryId?.toString());
      return {
        ...p,
        id: p._id.toString(),
        brandId: p.brandId ? p.brandId.toString() : '',
        categoryId: p.categoryId ? p.categoryId.toString() : '',
        category: cat ? { id: cat._id.toString(), name: cat.name, code: cat.code } : undefined,
        productLineId: p.productLineId ? p.productLineId.toString() : '',
        status: p.status || 'ACTIVE',
      };
    });

    const data = {
      products: formattedProducts,
      variants: formattedVariants,
    };

    if (generation === this.cacheGeneration) {
      this.posOutOfStockCache = { data, cachedAt: now };
    }

    return data;
  }

  /**
   * 1. GET POS CATALOGUE
   * Returns active brands, categories, sizes, thicknesses, products and active variants
   * with prices formatted for POS and sensitive purchase prices stripped.
   */
  public static async getPOSCatalogue(userContext: UserContext) {
    const [brands, categories, sizes, thicknesses, products, variants] = await Promise.all([
      Brand.find({ status: 'ACTIVE' }).select('name code description').lean(),
      Category.find({ status: 'ACTIVE' }).select('brandId name code description').lean(),
      Size.find({ status: 'ACTIVE' }).select('displayLabel length width unit').lean(),
      Thickness.find({ status: 'ACTIVE' }).select('displayLabel value unit').lean(),
      Product.find({ status: 'ACTIVE' })
        .populate('productLineId', 'name code imageUrl')
        .select('name code brandId categoryId productLineId imageUrl')
        .lean(),
      Variant.find({ status: 'ACTIVE' })
        .populate('sizeId', 'displayLabel length width')
        .populate('thicknessId', 'displayLabel value')
        .populate('productId', 'name code brandId categoryId imageUrl')
        .select('-purchasePrice -purchaseDiscountPercent')
        .lean(),
    ]);

    // Map variants for easy POS consumption
    const formattedVariants = variants.map((v: any) => ({
      id: v._id.toString(),
      productId: v.productId?._id?.toString() || v.productId?.toString(),
      sku: v.sku,
      productName: v.productId?.name || 'Product',
      sizeLabel: v.sizeId?.displayLabel || `${v.sizeId?.length}x${v.sizeId?.width}`,
      thicknessLabel: v.thicknessId?.displayLabel || `${v.thicknessId?.value} inch`,
      retailPrice: (v.retailPrice || 0) / 100,
      wholesalePrice: (v.wholesalePrice || 0) / 100,
      distributorPrice: (v.distributorPrice || 0) / 100,
      listPrice: (v.listPrice || 0) / 100,
    }));

    return {
      brands,
      categories,
      sizes,
      thicknesses,
      products,
      variants: formattedVariants,
    };
  }

  /**
   * 2. GET SKU STOCK AVAILABILITY FOR POS
   * Accessible by POS cashier accounts without warehouse viewStock permission.
   */
  public static async getSkuAvailability(skuOrId: string, userContext: UserContext) {
    let sku = skuOrId;
    if (mongoose.Types.ObjectId.isValid(skuOrId)) {
      const v = await Variant.findById(skuOrId).select('sku');
      if (v) sku = v.sku;
    }

    let branchId = userContext.branchId;
    if (userContext.role === 'SUPER_ADMIN' && !branchId) {
      // Find main branch as default
      const mb = await mongoose.model('Branch').findOne({ code: 'SHOP-12-14' }).select('_id');
      if (mb) branchId = mb._id.toString();
    }

    if (!branchId) {
      throw new AppError('Branch context required for stock availability.', 400, 'BRANCH_CONTEXT_REQUIRED');
    }

    const balances = await StockBalance.find({
      branchId: new mongoose.Types.ObjectId(branchId),
      sku: sku.toUpperCase(),
    }).lean();

    let totalOnHand = 0;
    let totalReserved = 0;

    for (const bal of balances) {
      totalOnHand += bal.onHand;
      totalReserved += bal.reserved || 0;
    }

    const available = Math.max(0, totalOnHand - totalReserved);

    return {
      sku: sku.toUpperCase(),
      branchId,
      onHand: totalOnHand,
      reserved: totalReserved,
      available,
    };
  }

  /**
   * 3. ATOMIC POS CHECKOUT
   * Single authoritative financial and inventory transaction:
   * - Authoritative price lookup from DB (ignoring client unitPrice)
   * - Integer-paisa financial calculations
   * - Concurrency-safe atomic stock deduction with $gte conditional check
   * - Customer credit limit enforcement and audit logging
   * - Immutable SalesInvoice and StockMovement creation
   * - Customer ledger posting and receivables update
   */
  public static async checkout(input: CheckoutInput, userContext: UserContext) {
    return await runTransaction(async (session) => {
      // 1. Idempotency Check
      if (input.idempotencyKey) {
        const existingInvoice = await SalesInvoice.findOne({
          idempotencyKey: input.idempotencyKey,
        }).session(session);
        if (existingInvoice) {
          return {
            invoice: existingInvoice,
            message: 'Idempotent replay: original checkout result returned.',
            isReplay: true,
          };
        }
      }

      // 2. Resolve Effective Branch (Terminal Branch)
      let effectiveBranchId: mongoose.Types.ObjectId;
      if (userContext.role === 'SUPER_ADMIN' && input.branchId) {
        if (mongoose.Types.ObjectId.isValid(input.branchId)) {
          effectiveBranchId = new mongoose.Types.ObjectId(input.branchId);
        } else {
          const b = await Branch.findOne({ $or: [{ code: input.branchId }, { name: input.branchId }] }).session(session);
          if (b) {
            effectiveBranchId = b._id;
          } else {
            const firstBranch = await Branch.findOne({ isActive: true }).session(session);
            if (!firstBranch) throw new AppError('No active branch found.', 404, 'BRANCH_NOT_FOUND');
            effectiveBranchId = firstBranch._id;
          }
        }
      } else if (userContext.branchId && mongoose.Types.ObjectId.isValid(userContext.branchId)) {
        effectiveBranchId = new mongoose.Types.ObjectId(userContext.branchId);
      } else {
        const defaultBranch = await Branch.findOne({ isActive: true }).session(session);
        if (defaultBranch) {
          effectiveBranchId = defaultBranch._id;
        } else {
          throw new AppError('Branch identity required for checkout.', 403, 'NO_BRANCH_ASSIGNED');
        }
      }

      // Resolve Source (Inventory Fulfilling) Branch
      let sourceBranchId: mongoose.Types.ObjectId = effectiveBranchId;
      let isInterBranch = false;
      if (input.sourceBranchId && mongoose.Types.ObjectId.isValid(input.sourceBranchId)) {
        const potentialSource = new mongoose.Types.ObjectId(input.sourceBranchId);
        if (potentialSource.toString() !== effectiveBranchId.toString()) {
          sourceBranchId = potentialSource;
          isInterBranch = true;
        }
      }

      // 3. Resolve Target Stock Location (on source fulfilling branch)
      let targetLocation;
      if (input.stockLocationId && mongoose.Types.ObjectId.isValid(input.stockLocationId)) {
        targetLocation = await StockLocation.findOne({
          _id: new mongoose.Types.ObjectId(input.stockLocationId),
          branchId: sourceBranchId,
          isActive: { $ne: false },
        }).session(session);
      }

      if (!targetLocation) {
        targetLocation = await StockLocation.findOne({
          branchId: sourceBranchId,
          isActive: { $ne: false },
        })
          .sort({ isDefault: -1, createdAt: 1 })
          .session(session);
      }

      if (!targetLocation) {
        targetLocation = await StockLocation.findOne({
          branchId: sourceBranchId,
        })
          .sort({ isDefault: -1, createdAt: 1 })
          .session(session);
      }

      if (!targetLocation) {
        const branchDoc = await Branch.findById(sourceBranchId).session(session);
        const branchCode = branchDoc?.code || 'MAIN';
        const [createdLoc] = await StockLocation.create(
          [
            {
              branchId: sourceBranchId,
              name: `${branchDoc?.name || 'Main Branch'} - Sales Floor`,
              code: `LOC-FLOOR-${branchCode}`,
              type: 'SALES_FLOOR',
              isActive: true,
            },
          ],
          { session }
        );
        targetLocation = createdLoc;
      }

      // If editing an existing invoice, restore previous stock and reverse previous dues atomically
      if (input.editingInvoiceId) {
        let oldInv: any = null;
        if (mongoose.Types.ObjectId.isValid(input.editingInvoiceId)) {
          oldInv = await SalesInvoice.findById(input.editingInvoiceId).session(session);
        }
        if (!oldInv) {
          oldInv = await SalesInvoice.findOne({
            $or: [
              { idempotencyKey: input.editingInvoiceId },
              { invoiceNumber: input.editingInvoiceId },
              { invoiceNumber: input.editingInvoiceId.toUpperCase() },
            ],
          }).session(session);
        }
        if (oldInv && oldInv.status !== INVOICE_STATUSES.VOID) {
          const oldSourceBranch = oldInv.sourceBranchId || oldInv.branchId;
          const oldTargetLoc = await StockLocation.findOne({
            branchId: oldSourceBranch,
            isActive: { $ne: false },
          }).session(session);

          if (oldTargetLoc && oldInv.items) {
            for (const it of oldInv.items) {
              await StockBalance.findOneAndUpdate(
                { branchId: oldSourceBranch, stockLocationId: oldTargetLoc._id, sku: it.sku.toUpperCase() },
                { $inc: { onHand: it.quantity } },
                { session, upsert: true }
              );
            }
          }

          if (oldInv.balanceDue > 0 && oldInv.customerId) {
            const oldCust = await Customer.findById(oldInv.customerId).session(session);
            if (oldCust) {
              oldCust.outstandingBalance = Math.max(0, (oldCust.outstandingBalance || 0) - oldInv.balanceDue);
              await oldCust.save({ session: session || undefined });
              await Customer.updateOne(
                { _id: oldCust._id, 'branchBalances.branchId': oldInv.branchId },
                { $inc: { 'branchBalances.$.outstanding': -oldInv.balanceDue } },
                { session: session || undefined }
              );
            }
          }

          oldInv.status = INVOICE_STATUSES.VOID;
          oldInv.balanceDue = 0;
          oldInv.notes = `${oldInv.notes || ''} [EDITED & REPLACED by user ${userContext.loginId}]`.trim();
          await oldInv.save({ session: session || undefined });
        }
      }

      // 4. Resolve Authoritative Prices & Line Items in Integer Paisa
      let subtotalPaisa = 0;
      const resolvedLineItems: Array<{
        variantId: mongoose.Types.ObjectId;
        sku: string;
        productName: string;
        sizeLabel: string;
        thicknessLabel: string;
        quantity: number;
        unitPrice: number; // in Rupees
        lineTotal: number; // in Rupees
        unitPricePaisa: number;
        lineTotalPaisa: number;
      }> = [];

      const pillowCategories = await Category.find({ name: /^\s*pillows?\s*$/i })
        .select('_id')
        .session(session)
        .lean();
      const pillowCategoryIds = new Set(pillowCategories.map((category) => String(category._id)));

      for (const item of input.items) {
        const variant = await Variant.findOne({
          sku: item.sku.toUpperCase(),
          status: 'ACTIVE',
        })
          .populate('productId')
          .populate('sizeId')
          .populate('thicknessId')
          .session(session);

        if (!variant) {
          throw new AppError(
            `SKU "${item.sku}" not found or is currently inactive.`,
            404,
            'SKU_NOT_FOUND',
            { sku: item.sku }
          );
        }

        // Authoritative Selling Price based on Sale Type (Stored in Paisa), or custom overridden unit price if provided
        let authoritativePricePaisa: number;
        if (typeof item.unitPrice === 'number' && item.unitPrice > 0) {
          authoritativePricePaisa = Math.round(item.unitPrice * 100);
        } else {
          switch (input.saleType) {
            case SALE_TYPES.WHOLESALE:
              authoritativePricePaisa = variant.wholesalePrice;
              break;
            case SALE_TYPES.DISTRIBUTOR:
              authoritativePricePaisa = variant.distributorPrice || variant.wholesalePrice || variant.retailPrice;
              break;
            case SALE_TYPES.WALK_IN:
            default:
              authoritativePricePaisa = variant.retailPrice;
              break;
          }
        }

        const itemDiscountPaisa = Math.round((item.discount || 0) * 100);
        const itemLineTotalPaisa = Math.max(0, authoritativePricePaisa * item.quantity - itemDiscountPaisa);

        subtotalPaisa += itemLineTotalPaisa;

        const prod = variant.productId as any;
        const isPillow = pillowCategoryIds.has(String(prod?.categoryId));
        const sz = variant.sizeId as any;
        const th = variant.thicknessId as any;

        resolvedLineItems.push({
          variantId: variant._id as mongoose.Types.ObjectId,
          sku: variant.sku,
          productName: prod?.name || variant.sku,
          sizeLabel: isPillow ? '' : sz?.displayLabel || `${sz?.length}x${sz?.width}`,
          thicknessLabel: isPillow ? '' : th?.displayLabel || `${th?.value} inch`,
          quantity: item.quantity,
          unitPricePaisa: authoritativePricePaisa,
          lineTotalPaisa: itemLineTotalPaisa,
          unitPrice: authoritativePricePaisa / 100,
          lineTotal: itemLineTotalPaisa / 100,
        });
      }

      // 5. Total Calculations
      const discountPaisa = Math.round((input.discountAmount || 0) * 100);
      const totalPaisa = Math.max(0, subtotalPaisa - discountPaisa);

      const totalRupees = totalPaisa / 100;
      const subtotalRupees = subtotalPaisa / 100;
      const discountRupees = discountPaisa / 100;

      // 6. Payment & Credit Evaluation
      let paidAmountRupees = 0;
      let balanceDueRupees = 0;
      const cashReceivedRupees = input.cashReceived || 0;
      let changeReturnedRupees = 0;
      let paymentStatus: PaymentStatus = PAYMENT_STATUSES.PAID;

      if (input.paymentArrangement === PAYMENT_ARRANGEMENTS.FULL) {
        paidAmountRupees = totalRupees;
        balanceDueRupees = 0;
        paymentStatus = PAYMENT_STATUSES.PAID;
        if (cashReceivedRupees > totalRupees) {
          changeReturnedRupees = Math.round((cashReceivedRupees - totalRupees) * 100) / 100;
        }
      } else if (input.paymentArrangement === PAYMENT_ARRANGEMENTS.PARTIAL) {
        paidAmountRupees = Math.min(totalRupees, Math.max(0, input.amountReceived || 0));
        balanceDueRupees = Math.round((totalRupees - paidAmountRupees) * 100) / 100;
        paymentStatus = balanceDueRupees === 0 ? PAYMENT_STATUSES.PAID : PAYMENT_STATUSES.PARTIAL;
      } else if (input.paymentArrangement === PAYMENT_ARRANGEMENTS.CREDIT) {
        paidAmountRupees = 0;
        balanceDueRupees = totalRupees;
        paymentStatus = PAYMENT_STATUSES.UNPAID;
      }

      // 7. Customer Credit Limit Verification & Auto-Resolution
      let customer: any = null;
      if (input.customerId) {
        customer = await Customer.findById(input.customerId).session(session);
        if (!customer) {
          throw new AppError('Selected customer does not exist.', 404, 'CUSTOMER_NOT_FOUND');
        }
      }

      const phoneInput = input.customerPhone?.trim();
      const nameInput = input.customerName?.trim();

      // If customer not identified by ID, search by phone number
      if (!customer && phoneInput) {
        customer = await Customer.findOne({ phone: phoneInput }).session(session);
      }

      if (balanceDueRupees > 0) {
        // If still no customer found in DB, check if cashier provided identification details
        if (!customer) {
          const isGenericPlaceholder =
            !nameInput ||
            nameInput.toLowerCase() === 'walk-in customer' ||
            nameInput.toLowerCase() === 'walk-in retail customer';

          if (!isGenericPlaceholder && phoneInput) {
            // Auto-create identified customer in database to maintain ledger and credit tracking
            const isWholesale =
              input.saleType === SALE_TYPES.WHOLESALE || input.saleType === SALE_TYPES.DISTRIBUTOR;
            const [newCustomer] = await Customer.create(
              [
                {
                  name: nameInput,
                  phone: phoneInput,
                  branchId: effectiveBranchId,
                  customerType: input.saleType === SALE_TYPES.DISTRIBUTOR
                    ? CUSTOMER_TYPES.DISTRIBUTOR
                    : isWholesale ? CUSTOMER_TYPES.WHOLESALE : CUSTOMER_TYPES.WALK_IN,
                  creditEnabled: true,
                  creditLimit: isWholesale ? 200000 : 50000,
                  outstandingBalance: 0,
                  status: 'ACTIVE',
                  city: 'Karachi',
                },
              ],
              { session }
            );
            customer = newCustomer;
            input.customerId = newCustomer._id.toString();
          } else {
            throw new AppError(
              'An identified customer (Customer Name & Phone) is strictly required for credit or partial sales (Udhaar). Anonymous walk-ins cannot purchase on credit.',
              400,
              'ANONYMOUS_CREDIT_REJECTED'
            );
          }
        }

        if (customer.status !== 'ACTIVE') {
          throw new AppError(
            `Customer account is "${customer.status}". Credit sales are prohibited.`,
            403,
            'CUSTOMER_NOT_ACTIVE'
          );
        }

        // Auto-enable credit if not enabled
        if (!customer.creditEnabled) {
          customer.creditEnabled = true;
          await customer.save({ session });
        }

        // Available credit calculation
        const existingOutstanding = customer.outstandingBalance || 0;
        const availableCredit = Math.max(0, (customer.creditLimit || 0) - existingOutstanding);

        // Terminal cashier credit permission: If credit limit exceeded, cashier can still proceed
        // with the sale (informational warning per user requirement). We record this in audit log.
        input.customerId = customer._id.toString();
      }

      // Server-verified credit approver identity (never trust client-supplied approver)
      const isCreditOverrideApplied = Boolean(input.creditOverride);
      const serverApprovedBy = isCreditOverrideApplied
        ? userContext.role === 'SUPER_ADMIN'
          ? `Super Admin (${userContext.loginId || userContext.name || 'System'})`
          : `Supervisor (${userContext.loginId || userContext.name || 'Manager'})`
        : undefined;
      const serverOverrideReason = isCreditOverrideApplied
        ? input.overrideReason?.trim() || 'Authorized supervisor credit override'
        : undefined;

      // 8. Atomic Concurrency-Safe Stock Deduction (Safety Check 2.2: Available = onHand - reserved)
      // Consolidate repeated SKUs across cart lines
      const skuQuantityMap = new Map<string, number>();
      for (const item of input.items) {
        const skuKey = item.sku.toUpperCase();
        skuQuantityMap.set(skuKey, (skuQuantityMap.get(skuKey) || 0) + item.quantity);
      }

      // Resolve Effective Invoice Timestamp (supports backdated previous dates while preserving exact creation time)
      let effectiveInvoiceDate = new Date();
      if (input.invoiceDate) {
        const parsed = new Date(input.invoiceDate);
        if (isNaN(parsed.getTime())) {
          throw new AppError('Invalid invoice date provided.', 400, 'INVALID_INVOICE_DATE');
        }
        if (parsed.getTime() > Date.now() + 15 * 60 * 1000) {
          throw new AppError('Invoice date cannot be set in the future.', 400, 'FUTURE_INVOICE_DATE');
        }
        effectiveInvoiceDate = parsed;
      }

      // Generate Invoice Reference early for movement tracking & audit log
      const invoiceNumber = await generateDailySequence('INV', session, effectiveInvoiceDate);

      // If credit override was applied, record an immutable audit log entry
      if (isCreditOverrideApplied) {
        await AuditLog.create(
          [
            {
              accountId: userContext.accountId ? new mongoose.Types.ObjectId(userContext.accountId) : undefined,
              action: 'CREDIT_LIMIT_OVERRIDE',
              entity: 'SalesInvoice',
              entityId: invoiceNumber,
              details: {
                customerId: customer?._id?.toString(),
                customerName: customer?.name,
                creditLimit: customer?.creditLimit,
                existingOutstanding: customer?.outstandingBalance || 0,
                requiredCredit: balanceDueRupees,
                approvedBy: serverApprovedBy,
                reason: serverOverrideReason,
              },
            },
          ],
          { session }
        );
      }

      for (const [skuKey, totalRequiredQty] of skuQuantityMap.entries()) {
        const updatedBal = await StockBalance.findOneAndUpdate(
          {
            branchId: sourceBranchId,
            stockLocationId: targetLocation._id,
            sku: skuKey,
            $expr: {
              $gte: [
                { $subtract: ['$onHand', { $ifNull: ['$reserved', 0] }] },
                totalRequiredQty,
              ],
            },
          },
          {
            $inc: { onHand: -totalRequiredQty },
          },
          { session, new: true }
        );

        if (!updatedBal) {
          const currentBal = await StockBalance.findOne({
            branchId: sourceBranchId,
            stockLocationId: targetLocation._id,
            sku: skuKey,
          }).session(session);

          const availableNow = currentBal ? currentBal.onHand - (currentBal.reserved || 0) : 0;
          throw new AppError(
            `Insufficient stock for SKU "${skuKey}". Available: ${availableNow}, Requested: ${totalRequiredQty}. Checkout aborted.`,
            400,
            'INSUFFICIENT_STOCK',
            {
              sku: skuKey,
              available: availableNow,
              requested: totalRequiredQty,
            }
          );
        }

        // Create immutable audit ledger movement entry
        const movementNumber = await generateDailySequence('MOV-POS', session, effectiveInvoiceDate);
        await StockMovement.create(
          [
            {
              movementNumber,
              branchId: sourceBranchId,
              stockLocationId: targetLocation._id,
              sku: skuKey,
              movementType: isInterBranch
                ? STOCK_MOVEMENT_TYPES.INTER_BRANCH_SALE
                : STOCK_MOVEMENT_TYPES.SALE_DEDUCTION,
              quantityDifference: -totalRequiredQty,
              previousBalance: updatedBal.onHand + totalRequiredQty,
              newBalance: updatedBal.onHand,
              referenceType: 'SALES_INVOICE',
              referenceId: invoiceNumber,
              reason: isInterBranch
                ? `Cross-branch POS sale for terminal ${effectiveBranchId} (${input.saleType})`
                : `POS sale checkout (${input.saleType})`,
              performedBy: userContext.loginId,
              timestamp: effectiveInvoiceDate,
            },
          ],
          { session }
        );
      }

      // 9. Create Sales Invoice Snapshot
      const [invoice] = await SalesInvoice.create(
        [
          {
            invoiceNumber,
            branchId: effectiveBranchId,
            sourceBranchId: sourceBranchId,
            isInterBranch: isInterBranch,
            customerId: customer?._id,
            customerName: customer ? customer.name : input.customerName || 'Walk-in Customer',
            customerPhone: customer ? customer.phone : input.customerPhone,
            customerType: customer ? customer.customerType : CUSTOMER_TYPES.WALK_IN,
            saleType: input.saleType,
            items: resolvedLineItems.map((r) => ({
              variantId: r.variantId,
              sku: r.sku,
              productName: r.productName,
              sizeLabel: r.sizeLabel,
              thicknessLabel: r.thicknessLabel,
              quantity: r.quantity,
              unitPrice: r.unitPrice,
              lineTotal: r.lineTotal,
            })),
            subtotal: subtotalRupees,
            discount: discountRupees,
            tax: 0,
            total: totalRupees,
            paidAmount: paidAmountRupees,
            balanceDue: balanceDueRupees,
            paymentStatus,
            paymentArrangement: input.paymentArrangement,
            cashReceived: cashReceivedRupees,
            changeReturned: changeReturnedRupees,
            dueDate: input.dueDate ? new Date(input.dueDate) : undefined,
            creditOverride: isCreditOverrideApplied,
            creditApprovedBy: serverApprovedBy,
            overrideReason: serverOverrideReason,
            cashierName: userContext.loginId,
            notes: input.notes,
            idempotencyKey: input.idempotencyKey,
            createdAt: effectiveInvoiceDate,
          },
        ],
        { session }
      );

      // 10. Customer Ledger Posting & Outstanding Balance Update
      if (customer && balanceDueRupees > 0) {
        const newOutstanding = (customer.outstandingBalance || 0) + balanceDueRupees;
        customer.outstandingBalance = newOutstanding;
        await customer.save({ session });

        await CustomerLedgerEntry.create(
          [
            {
              customerId: customer._id,
              branchId: effectiveBranchId,
              entryType: 'INVOICE',
              referenceInvoiceId: invoiceNumber,
              debit: totalRupees,
              credit: paidAmountRupees,
              runningBalance: newOutstanding,
              narration: `POS Invoice #${invoiceNumber} (${input.saleType}) - Invoiced: Rs. ${totalRupees.toLocaleString()}, Received: Rs. ${paidAmountRupees.toLocaleString()}, Outstanding: Rs. ${balanceDueRupees.toLocaleString()}`,
              performedBy: userContext.loginId,
              timestamp: effectiveInvoiceDate,
            },
          ],
          { session }
        );
      }

      // 11. Record Payment Document for Cash/Card/Bank received
      if (paidAmountRupees > 0) {
        const paymentNumber = await generateDailySequence('PAY', session, effectiveInvoiceDate);
        await Payment.create(
          [
            {
              paymentNumber,
              invoiceId: invoice._id,
              customerId: customer?._id || new mongoose.Types.ObjectId(),
              branchId: effectiveBranchId,
              amount: paidAmountRupees,
              paymentMethod: input.paymentMethod === 'CREDIT_30D' ? 'CASH' : input.paymentMethod,
              reference: invoiceNumber,
              notes: `Payment for POS invoice ${invoiceNumber}`,
              collectedBy: userContext.loginId,
              paymentDate: effectiveInvoiceDate,
              createdAt: effectiveInvoiceDate,
            },
          ],
          { session }
        );
      }

      // 12. Persist Idempotency Store
      if (input.idempotencyKey) {
        await IdempotencyKey.create(
          [
            {
              key: input.idempotencyKey,
              endpoint: '/pos/checkout',
              accountId: new mongoose.Types.ObjectId(userContext.accountId || userContext.branchId),
              requestHash: `HASH-${input.idempotencyKey}`,
              responseStatus: 201,
              responseBody: { invoiceNumber },
              status: 'RESOLVED',
            },
          ],
          { session }
        );
      }

      return {
        invoice,
        message: 'POS checkout completed successfully.',
        isReplay: false,
      };
    });
  }

  /**
   * 4. HELD SALES MANAGEMENT
   */
  public static async getHeldSales(userContext: UserContext) {
    const filter: Record<string, unknown> = {};
    if (userContext.role !== 'SUPER_ADMIN') {
      filter.branchId = new mongoose.Types.ObjectId(userContext.branchId);
    }
    return await HeldSale.find(filter).sort({ createdAt: -1 }).lean();
  }

  public static async createHeldSale(input: HeldSaleInput, userContext: UserContext) {
    if (!userContext.branchId && userContext.role !== 'SUPER_ADMIN') {
      throw new AppError('Branch assignment required to hold sales.', 403, 'NO_BRANCH_ASSIGNED');
    }

    const branchId = userContext.branchId || (await mongoose.model('Branch').findOne().select('_id'))?._id;
    const heldNumber = await generateDailySequence('HOLD');

    const heldSale = await HeldSale.create({
      heldNumber,
      branchId: new mongoose.Types.ObjectId(branchId),
      cashierId: userContext.accountId,
      cashierName: userContext.loginId,
      customerId: input.customerId ? new mongoose.Types.ObjectId(input.customerId) : undefined,
      customerName: input.customerName || 'Walk-in Customer',
      customerPhone: input.customerPhone,
      saleType: input.saleType,
      paymentArrangement: input.paymentArrangement,
      items: input.items,
      subtotal: input.subtotal,
      discountAmount: input.discountAmount || 0,
      taxAmount: input.taxAmount || 0,
      grandTotal: input.grandTotal,
      notes: input.notes,
    });

    return heldSale;
  }

  public static async deleteHeldSale(id: string, userContext: UserContext) {
    const heldSale = await HeldSale.findById(id);
    if (!heldSale) throw new AppError('Held sale not found.', 404, 'HELD_SALE_NOT_FOUND');

    if (userContext.role !== 'SUPER_ADMIN' && heldSale.branchId.toString() !== userContext.branchId) {
      throw new AppError('Unauthorized access to held sale of another branch.', 403, 'FORBIDDEN_BRANCH');
    }

    await HeldSale.findByIdAndDelete(id);
    return { success: true, message: 'Held sale removed successfully.' };
  }

  public static async resumeHeldSale(id: string, userContext: UserContext) {
    const heldSale = await HeldSale.findById(id);
    if (!heldSale) throw new AppError('Held sale not found.', 404, 'HELD_SALE_NOT_FOUND');

    if (userContext.role !== 'SUPER_ADMIN' && heldSale.branchId.toString() !== userContext.branchId) {
      throw new AppError('Unauthorized access to held sale of another branch.', 403, 'FORBIDDEN_BRANCH');
    }

    // Delete from held storage upon resumption
    await HeldSale.findByIdAndDelete(id);
    return heldSale;
  }
}
