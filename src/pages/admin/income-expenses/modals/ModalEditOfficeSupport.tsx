// Modal for OFFICE SUPPORT manual entries (EBITDA: Interest, Taxes,
// Depreciation, Amortization). These are edited only on the All Cars page;
// values are stored under car_id = 0 (same pattern as Parking Airport QB).
import React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useIncomeExpense } from "../context/IncomeExpenseContext";
import ReceiptUploadZone from "../components/ReceiptUploadZone";
import AmountBreakdown from "../components/AmountBreakdown";
import FormReceiptInModal from "../components/FormReceiptInModal";
import { useImageUpload } from "../utils/useImageUpload";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Human-readable labels for every officeSupport field that can appear here.
// Only the EBITDA rows are wired up as editable today; the full map is kept so
// any future officeSupport-editable rows render a sensible title.
const FIELD_LABELS: { [key: string]: string } = {
  // EBITDA manual entries. EBITDA Taxes uses ebitdaTaxes (distinct from the
  // operational taxesLicense row shown under OPERATING EXPENSES (OFFICE
  // SUPPORT)).
  vehicleLoanInterestExpense: "Vehicle Loan Interest",
  cardBankInterestExpense: "Card & Bank Interest",
  carInsurancePaid: "Car Insurance paid (QuickBooks Insurance Car Fleet)",
  gpsPaidBouncie: "GPS paid (QuickBooks Bouncie)",
  gpsPaidAmazon: "GPS paid (QuickBooks Amazon - Bouncie trackers)",
  invoiceMarkupCharged: "Invoice Markup - Charged to car owners (Commissions: Invoice tab, Retail)",
  invoiceMarkupPaid: "Invoice Markup - Paid (Commissions: Invoice tab, Wholesale)",
  turoClaimsIncome: "Income Turo Claims (paid to GLA; total loss left out)",
  lotSubleaseIncome: "Income Lot Sublease (Eric Kwan, Jared Cook)",
  ebitdaTaxes: "Taxes",
  depreciationExpense: "Depreciation",
  amortizationExpense: "Amortization",
  // OPERATING EXPENSES (OFFICE SUPPORT) rows — every category in that section
  // is a manual entry on the All Cars page.
  accountingProfessionalFees: "Accounting & Professional Fees",
  advertizing: "Advertising",
  bankCharges: "Bank & Credit Card Fees",
  computerInternet: "Computer & Internet",
  deliveryPostageFreight: "Delivery, Postage & Freight",
  detailShopEquipment: "Detail Shop Equipment",
  duesSubscription: "Dues & Subscription",
  // QuickBooks Auto:Electric Charge (Cathy, 2026-11-26).
  evCharges: "EV Charges",
  outsideStaffContractors: "Labor Outside & Staff Contractors",
  laborSellingCarsCommission: "Labor Selling Cars Commission",
  laborStaffCleaningDetailing: "Labor Staff Cleaning & Detailing",
  laborStaffCommissions: "Labor Staff Commissions",
  laborStaffDrivers: "Labor Staff Drivers",
  laborHumanResources: "Labor Staff Human Resources",
  laborStaffInspection: "Labor Staff Inspection",
  laborMarketing: "Labor Staff Marketers",
  laborSales: "Labor Staff Sales",
  laborSoftware: "Labor Staff Software",
  legalProfessional: "Legal & Professional",
  officeExpense: "Office Expense",
  equipment: "Equipment",
  staffAppreciationMeal: "Staff Appreciation / Meal",
  officeRent: "Office Rent",
  ownerDistributions: "Owner Distributions",
  parkNJetBooth: "Parking & Garage",
  printing: "Printing",
  quickbooksPaymentsFees: "QuickBooks Payments Fees",
  referral: "Referral",
  repairsMaintenance: "Repairs & Maintenance",
  securityCameras: "Security Cameras",
  suppliesMaterials: "Supplies & Materials",
  telephone: "Telephone",
  // QuickBooks categories (Cathy, 2026-11-25).
  payrollTaxes: "Payroll Taxes",
  detailShopChemicals: "Detail Shop Chemicals",
  storageUnit: "Storage Unit",
  utilities: "Utilities",
  wagesOwner: "Wages – Owner",
  furniture: "Furniture",
};

export default function ModalEditOfficeSupport() {
  const { editingCell, setEditingCell, saveChanges, isSaving, year, carId, getFormAmount } = useIncomeExpense();

  const monthName = editingCell ? MONTHS[editingCell.month - 1] : "";
  const isOpen = !!editingCell && editingCell.category === "officeSupport";

  const {
    imageFiles, existingImages, isUploading, isLoadingImages,
    fileInputRef, handleFileChange, handleFilesDropped,
    handleRemoveImage, handleRemoveExistingImage, uploadImages, resetImages,
  } = useImageUpload(carId, year, isOpen ? editingCell.category : "", editingCell?.field || "", editingCell?.month || 1);

  const handleClose = () => {
    setEditingCell(null);
    resetImages();
  };

  const handleSave = async () => {
    if (!editingCell) return;
    if (imageFiles.length > 0) await uploadImages();
    saveChanges({
      category: editingCell.category,
      field: editingCell.field,
      month: editingCell.month,
      value: editingCell.value,
    });
  };

  if (!editingCell || editingCell.category !== "officeSupport") return null;

  const fieldName = FIELD_LABELS[editingCell.field] || editingCell.field;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="bg-card border-border text-foreground max-w-md">
        <DialogHeader>
          <DialogTitle className="text-foreground text-lg">
            Update {fieldName}
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Enter {fieldName.toLowerCase()} for {monthName} {year}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div>
            <Label className="text-muted-foreground text-xs">Type:</Label>
            <div className="text-foreground text-sm font-medium mt-1">{fieldName}</div>
          </div>

          <div>
            <Label className="text-muted-foreground text-xs">Date:</Label>
            <div className="text-foreground text-sm font-medium mt-1">
              {monthName} {year}
            </div>
          </div>

          <div>
            <Label className="text-muted-foreground text-xs">Manual Amount</Label>
            <Input
              type="number"
              value={editingCell.value}
              onChange={(e) =>
                setEditingCell({
                  ...editingCell,
                  value: parseFloat(e.target.value) || 0,
                })
              }
              className="bg-card border-border text-foreground text-sm mt-1"
              step="0.01"
              autoFocus
            />
            <p className="text-[11px] text-muted-foreground mt-1">
              Manually-entered amount. Set to 0 to remove it; the Form Amount is unaffected.
            </p>
          </div>

          <AmountBreakdown
            formAmount={getFormAmount(editingCell.category, editingCell.field, editingCell.month)}
            manualAmount={editingCell.value}
          />

          <FormReceiptInModal carId={carId} year={year} editingCell={editingCell} isOpen={isOpen} />

          <ReceiptUploadZone
            inputId="receipt-upload-officesupport"
            imageFiles={imageFiles}
            existingImages={existingImages}
            isLoadingImages={isLoadingImages}
            fileInputRef={fileInputRef}
            onFileChange={handleFileChange}
            onFilesDropped={handleFilesDropped}
            onRemoveNew={handleRemoveImage}
            onRemoveExisting={handleRemoveExistingImage}
          />
        </div>

        <DialogFooter className="flex gap-2">
          <Button
            onClick={handleClose}
            variant="outline"
            className="flex-1 border-border text-muted-foreground hover:text-foreground hover:bg-muted"
          >
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={isSaving || isUploading}
            className="flex-1 bg-primary text-primary-foreground hover:bg-primary/80"
          >
            {isSaving || isUploading ? "Saving..." : imageFiles.length > 0 ? `Save & Upload ${imageFiles.length} Image${imageFiles.length > 1 ? "s" : ""}` : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
