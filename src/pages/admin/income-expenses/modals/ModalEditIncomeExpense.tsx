// Modal for INCOME & EXPENSES category
import React, { useState, useEffect, useRef } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import { useIncomeExpense } from "../context/IncomeExpenseContext";
import FormReceiptInModal from "../components/FormReceiptInModal";
import ReceiptUploadZone from "../components/ReceiptUploadZone";
import AmountBreakdown from "../components/AmountBreakdown";
import { useImageUpload } from "../utils/useImageUpload";
import { buildApiUrl } from "@/lib/queryClient";
import { formatAmount } from "@/lib/formatAmount";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Helper to get value by month
const getMonthValue = (arr: any[], month: number, field: string): number => {
  if (!arr || !Array.isArray(arr)) return 0;
  const item = arr.find((x) => x && x.month === month);
  if (!item) return 0;
  const value = item[field];
  if (value === null || value === undefined) return 0;
  const numValue = Number(value);
  return isNaN(numValue) ? 0 : numValue;
};

export default function ModalEditIncomeExpense() {
  const { editingCell, setEditingCell, updateCell, saveChanges, isSaving, year, carId, monthModes, data, dynamicSubcategories, getFormAmount } = useIncomeExpense();
  const [remarks, setRemarks] = useState("");

  const monthName = editingCell ? MONTHS[editingCell.month - 1] : "";
  const isOpen = !!editingCell && editingCell.category === "income";

  const {
    imageFiles,
    existingImages,
    isUploading,
    isLoadingImages,
    fileInputRef,
    handleFileChange,
    handleFilesDropped,
    handleRemoveImage,
    handleRemoveExistingImage,
    uploadImages,
    resetImages,
  } = useImageUpload(
    carId,
    year,
    isOpen ? editingCell.category : "",
    editingCell?.field || "",
    editingCell?.month || 1
  );

  // Load remarks only when modal opens (not on every editingCell change)
  // Use a ref to track if we've already loaded remarks for this cell
  const remarksLoadedRef = useRef<string>("");
  
  useEffect(() => {
    if (isOpen && editingCell) {
      // Create a unique key for this cell
      const cellKey = `${editingCell.category}-${editingCell.field}-${editingCell.month}`;
      
      // Only load remarks if we haven't loaded them for this cell yet
      if (remarksLoadedRef.current !== cellKey) {
        remarksLoadedRef.current = cellKey;
        
        const loadRemarks = async () => {
          try {
            const response = await fetch(
              buildApiUrl(`/api/income-expense/remarks?carId=${carId}&year=${year}&month=${editingCell.month}&category=${editingCell.category}&field=${editingCell.field}`),
              { credentials: "include" }
            );
            if (response.ok) {
              const data = await response.json();
              setRemarks(data.remarks || "");
            }
          } catch (error) {
            // Failed to load remarks
          }
        };
        loadRemarks();
      }
    } else if (!isOpen) {
      // Reset the ref when modal closes
      remarksLoadedRef.current = "";
    }
  }, [isOpen, editingCell?.category, editingCell?.field, editingCell?.month, carId, year]);

  const handleClose = () => {
    setEditingCell(null);
    setRemarks("");
    resetImages();
  };

  const handleSave = async () => {
    if (!editingCell) return;
    
    try {
      // Upload images first if there are any new ones (skip for management/owner split)
      if (imageFiles.length > 0 && editingCell.field !== "carManagementSplit" && editingCell.field !== "carOwnerSplit" && editingCell.field !== "coHostSplit" && editingCell.field !== "glaSplit") {
        await uploadImages();
      }
    
      // Save the change with remarks - remarks will be included in the save request
      // The saveChanges function will send remarks along with the value.
      //
      // GLA Split editing depends on ownership:
      //  • Externally-owned car: GLA % and Co-Host % are the two halves of ONE
      //    split (sum = 100). GLA Split has no field of its own here, so editing
      //    the GLA % writes the inverse to `coHostSplit` (GLA% = 100 − coHost%);
      //    the Co-Host row re-derives from it.
      //  • GLA-owned car: GLA Split mirrors the Car Management Split and has its
      //    OWN independent field (`glaSplit`) — NOT a 100-complement of the
      //    co-host %. Save it directly.
      const isGlaSplit = editingCell.field === "glaSplit";
      const isGlaOwned = Boolean((data as any)?.isGlaOwned);
      const convertGlaToCoHost = isGlaSplit && !isGlaOwned;
      saveChanges({
        category: editingCell.category,
        field: convertGlaToCoHost ? "coHostSplit" : editingCell.field,
        month: editingCell.month,
        value: convertGlaToCoHost ? 100 - editingCell.value : editingCell.value,
        remarks: remarks.trim(), // Include remarks in the save
      });
    } catch (error) {
      // Error already handled in uploadImages or fetch
      console.error("Error saving:", error);
    }
  };

  if (!editingCell || editingCell.category !== "income") return null;

  // Get friendly field name
  const fieldNames: { [key: string]: string } = {
    rentalIncome: "Income Car Rentals - Turo (Trip Income)",
    deliveryIncome: "Income Delivery",
    electricPrepaidIncome: "Income Electric Prepaid",
    smokingFines: "Income Smoking Fines",
    gasPrepaidIncome: "Income Gas Prepaid",
    gasPrepaidOwnerIncome: "Income Gas Prepaid (100% Owner Share)",
    skiRacksIncome: "Income Ski Racks",
    milesIncome: "Income Miles",
    childSeatIncome: "Income Car Seats",
    coolersIncome: "Income Coolers/Camp Chairs",
    insuranceWreckIncome: "Income Turo Claims & Insurance Payments",
    otherIncome: "Income Other Turo",
    otherCreditIncome: "Income Other Credit",
    guestCancellationIncome: "Income Guest Cancellation",
    gasReimbursementIncome: "Income Gas Reimbursed",
    onTripChargingIncome: "Income EV On-Trip Charging Reimbursed",
    postTripChargingIncome: "Income EV Post-Trip Charging Reimbursed",
    negativeBalanceCarryOver: "Negative Balance Carry Over",
    carPayment: "Car Payment",
    carManagementTotalExpenses: "Car Management Total Expenses",
    carOwnerTotalExpenses: "Car Owner Total Expenses",
    coHostSplit: "Co-Host Split",
    glaSplit: "GLA Split",
  };

  const fieldName = fieldNames[editingCell.field] || editingCell.field;

  // Get all values for the current month (only for management/owner split)
  const month = editingCell.month;
  const isManagementSplit = editingCell.field === "carManagementSplit" || editingCell.field === "carOwnerSplit";
  // Co-Host Split is a plain editable percentage (0–100): no receipts, no
  // form-amount breakdown, and no Car Management/Owner subcategory panel.
  // GLA Split shares the co-host's plain-percentage UI. Its value in the editor
  // is the GLA % itself (0–100); handleSave converts it to coHostSplit on save.
  const isGlaSplit = editingCell.field === "glaSplit";
  const isCoHostSplit = editingCell.field === "coHostSplit";
  // GLA-owned cars: Co-Host/GLA split mirror the Car Owner/Management Split with
  // their OWN independent %s (not 100-complements). Externally-owned cars: GLA %
  // and Co-Host % are the two halves of one split (sum = 100).
  const isGlaOwned = Boolean((data as any)?.isGlaOwned);
  // Fields whose value is a percentage (drives the % input + suppresses the
  // currency/receipt UI). Management split uses the big breakdown panel;
  // co-host / GLA split use the same simple % input without that panel.
  const isPercentField = isManagementSplit || isCoHostSplit || isGlaSplit;
  
  // Value + approved-form-amount for a form-aware cell, matching EditableCell/
  // CategoryRow so this breakdown panel never understates a field that has an
  // approved expense-form submission on top of (or instead of) its manual
  // value. Without this, fields like Oil/Lube showed $0 here while the real
  // I&E grid showed the form-augmented total (Cathy: "Oil Lube is not showing").
  const withForm = (category: string, field: string, manual: number): number =>
    manual + getFormAmount(category, field, month);

  // Income values
  const incomeValues = isManagementSplit ? {
    rentalIncome: withForm("income", "rentalIncome", getMonthValue(data.incomeExpenses, month, "rentalIncome")),
    deliveryIncome: withForm("income", "deliveryIncome", getMonthValue(data.incomeExpenses, month, "deliveryIncome")),
    electricPrepaidIncome: withForm("income", "electricPrepaidIncome", getMonthValue(data.incomeExpenses, month, "electricPrepaidIncome")),
    smokingFines: withForm("income", "smokingFines", getMonthValue(data.incomeExpenses, month, "smokingFines")),
    gasPrepaidIncome: withForm("income", "gasPrepaidIncome", getMonthValue(data.incomeExpenses, month, "gasPrepaidIncome")),
    gasPrepaidOwnerIncome: getMonthValue(data.incomeExpenses, month, "gasPrepaidOwnerIncome"),
    skiRacksIncome: withForm("income", "skiRacksIncome", getMonthValue(data.incomeExpenses, month, "skiRacksIncome")),
    milesIncome: withForm("income", "milesIncome", getMonthValue(data.incomeExpenses, month, "milesIncome")),
    childSeatIncome: withForm("income", "childSeatIncome", getMonthValue(data.incomeExpenses, month, "childSeatIncome")),
    coolersIncome: withForm("income", "coolersIncome", getMonthValue(data.incomeExpenses, month, "coolersIncome")),
    insuranceWreckIncome: withForm("income", "insuranceWreckIncome", getMonthValue(data.incomeExpenses, month, "insuranceWreckIncome")),
    otherIncome: withForm("income", "otherIncome", getMonthValue(data.incomeExpenses, month, "otherIncome")),
    otherCreditIncome: withForm("income", "otherCreditIncome", getMonthValue(data.incomeExpenses, month, "otherCreditIncome")),
    guestCancellationIncome: withForm("income", "guestCancellationIncome", getMonthValue(data.incomeExpenses, month, "guestCancellationIncome")),
    gasReimbursementIncome: withForm("income", "gasReimbursementIncome", getMonthValue(data.incomeExpenses, month, "gasReimbursementIncome")),
    onTripChargingIncome: withForm("income", "onTripChargingIncome", getMonthValue(data.incomeExpenses, month, "onTripChargingIncome")),
    postTripChargingIncome: withForm("income", "postTripChargingIncome", getMonthValue(data.incomeExpenses, month, "postTripChargingIncome")),
  } : null;

  // Direct Delivery values
  const directDeliveryValues = isManagementSplit ? {
    laborCarCleaning: withForm("directDelivery", "laborCarCleaning", getMonthValue(data.directDelivery, month, "laborCarCleaning")),
    laborDelivery: withForm("directDelivery", "laborDelivery", getMonthValue(data.directDelivery, month, "laborDelivery")),
    parkingAirport: withForm("directDelivery", "parkingAirport", getMonthValue(data.directDelivery, month, "parkingAirport")),
    parkingAirportNotReimbursed: withForm("directDelivery", "parkingAirportNotReimbursed", getMonthValue(data.directDelivery, month, "parkingAirportNotReimbursed")),
    parkingLot: withForm("directDelivery", "parkingLot", getMonthValue(data.directDelivery, month, "parkingLot")),
    uberLyftLime: withForm("directDelivery", "uberLyftLime", getMonthValue(data.directDelivery, month, "uberLyftLime")),
  } : null;

  // COGS values
  const cogsValues = isManagementSplit ? {
    autoBodyShopWreck: withForm("cogs", "autoBodyShopWreck", getMonthValue(data.cogs, month, "autoBodyShopWreck")),
    alignment: withForm("cogs", "alignment", getMonthValue(data.cogs, month, "alignment")),
    battery: withForm("cogs", "battery", getMonthValue(data.cogs, month, "battery")),
    brakes: withForm("cogs", "brakes", getMonthValue(data.cogs, month, "brakes")),
    carPayment: withForm("cogs", "carPayment", getMonthValue(data.cogs, month, "carPayment")),
    carInsurance: withForm("cogs", "carInsurance", getMonthValue(data.cogs, month, "carInsurance")),
    carSeats: withForm("cogs", "carSeats", getMonthValue(data.cogs, month, "carSeats")),
    cleaningSuppliesTools: withForm("cogs", "cleaningSuppliesTools", getMonthValue(data.cogs, month, "cleaningSuppliesTools")),
    emissions: withForm("cogs", "emissions", getMonthValue(data.cogs, month, "emissions")),
    gpsSystem: withForm("cogs", "gpsSystem", getMonthValue(data.cogs, month, "gpsSystem")),
    keyFob: withForm("cogs", "keyFob", getMonthValue(data.cogs, month, "keyFob")),
    laborCleaning: withForm("cogs", "laborCleaning", getMonthValue(data.cogs, month, "laborCleaning")),
    licenseRegistration: withForm("cogs", "licenseRegistration", getMonthValue(data.cogs, month, "licenseRegistration")),
    mechanic: withForm("cogs", "mechanic", getMonthValue(data.cogs, month, "mechanic")),
    oilLube: withForm("cogs", "oilLube", getMonthValue(data.cogs, month, "oilLube")),
    parts: withForm("cogs", "parts", getMonthValue(data.cogs, month, "parts")),
    skiRacks: withForm("cogs", "skiRacks", getMonthValue(data.cogs, month, "skiRacks")),
    tickets: withForm("cogs", "tickets", getMonthValue(data.cogs, month, "tickets")),
    tiredAirStation: withForm("cogs", "tiredAirStation", getMonthValue(data.cogs, month, "tiredAirStation")),
    tires: withForm("cogs", "tires", getMonthValue(data.cogs, month, "tires")),
    towingImpoundFees: withForm("cogs", "towingImpoundFees", getMonthValue(data.cogs, month, "towingImpoundFees")),
    uberLyftLime: withForm("cogs", "uberLyftLime", getMonthValue(data.cogs, month, "uberLyftLime")),
    windshield: withForm("cogs", "windshield", getMonthValue(data.cogs, month, "windshield")),
    wipers: withForm("cogs", "wipers", getMonthValue(data.cogs, month, "wipers")),
  } : null;

  // Parking Fee & Labor values (not form-aware — no approved-form category maps here)
  const parkingFeeLaborValues = isManagementSplit ? {
    glaParkingFee: getMonthValue(data.parkingFeeLabor, month, "glaParkingFee"),
    laborCleaning: getMonthValue(data.parkingFeeLabor, month, "laborCleaning"),
  } : null;

  // Reimbursed Bills values
  const reimbursedBillsValues = isManagementSplit ? {
    electricReimbursed: withForm("reimbursedBills", "electricReimbursed", getMonthValue(data.reimbursedBills, month, "electricReimbursed")),
    electricNotReimbursed: withForm("reimbursedBills", "electricNotReimbursed", getMonthValue(data.reimbursedBills, month, "electricNotReimbursed")),
    gasReimbursed: withForm("reimbursedBills", "gasReimbursed", getMonthValue(data.reimbursedBills, month, "gasReimbursed")),
    gasNotReimbursed: withForm("reimbursedBills", "gasNotReimbursed", getMonthValue(data.reimbursedBills, month, "gasNotReimbursed")),
    gasServiceRun: withForm("reimbursedBills", "gasServiceRun", getMonthValue(data.reimbursedBills, month, "gasServiceRun")),
    parkingAirport: withForm("reimbursedBills", "parkingAirport", getMonthValue(data.reimbursedBills, month, "parkingAirport")),
    uberLyftLimeNotReimbursed: withForm("reimbursedBills", "uberLyftLimeNotReimbursed", getMonthValue(data.reimbursedBills, month, "uberLyftLimeNotReimbursed")),
    uberLyftLimeReimbursed: withForm("reimbursedBills", "uberLyftLimeReimbursed", getMonthValue(data.reimbursedBills, month, "uberLyftLimeReimbursed")),
    towingImpoundFeesNotReimbursed: withForm("reimbursedBills", "towingImpoundFeesNotReimbursed", getMonthValue(data.reimbursedBills, month, "towingImpoundFeesNotReimbursed")),
    oilLubeNotReimbursed: withForm("reimbursedBills", "oilLubeNotReimbursed", getMonthValue(data.reimbursedBills, month, "oilLubeNotReimbursed")),
    creditToCarOwner: withForm("reimbursedBills", "creditToCarOwner", getMonthValue(data.reimbursedBills, month, "creditToCarOwner")),
  } : null;
  
  // Calculate totals
  const totalDirectDelivery = isManagementSplit && directDeliveryValues ? 
    Object.values(directDeliveryValues).reduce((sum, val) => sum + val, 0) +
    dynamicSubcategories.directDelivery.reduce((sum, subcat) => {
      const monthValue = subcat.values.find((v: any) => v.month === month);
      return sum + (monthValue?.value || 0);
    }, 0) : 0;
  
  const totalCogs = isManagementSplit && cogsValues ? 
    Object.values(cogsValues).reduce((sum, val) => sum + val, 0) +
    dynamicSubcategories.cogs.reduce((sum, subcat) => {
      const monthValue = subcat.values.find((v: any) => v.month === month);
      return sum + (monthValue?.value || 0);
    }, 0) : 0;
  
  const totalParkingFeeLabor = isManagementSplit && parkingFeeLaborValues ? 
    Object.values(parkingFeeLaborValues).reduce((sum, val) => sum + val, 0) +
    dynamicSubcategories.parkingFeeLabor.reduce((sum, subcat) => {
      const monthValue = subcat.values.find((v: any) => v.month === month);
      return sum + (monthValue?.value || 0);
    }, 0) : 0;
  
  const totalReimbursedBills = isManagementSplit && reimbursedBillsValues ? 
    Object.values(reimbursedBillsValues).reduce((sum, val) => sum + val, 0) +
    dynamicSubcategories.reimbursedBills.reduce((sum, subcat) => {
      const monthValue = subcat.values.find((v: any) => v.month === month);
      return sum + (monthValue?.value || 0);
    }, 0) : 0;
  
  // An unset percent falls back to the car's configured default, not 0 — a
  // synthesized month carries no split field, and `|| 0` turned that into a
  // real 0%, zeroing the expense share. A stored 0 is honoured. The
  // isManagementSplit guard is unchanged: non-split rows still use 0.
  const splitRow = data.incomeExpenses?.find((x: any) => x && x.month === month);
  const rawMgmtStored = splitRow?.carManagementSplit;
  const storedMgmtPercent = isManagementSplit
    ? (rawMgmtStored != null
        ? Number(rawMgmtStored)
        : (data.formulaSetting?.carManagementSplitPercent ?? 50))
    : 0;
  const mgmtPercent = storedMgmtPercent / 100;
  const rawOwnerStored = splitRow?.carOwnerSplit;
  const storedOwnerPercent = isManagementSplit
    ? (rawOwnerStored != null
        ? Number(rawOwnerStored)
        : (data.formulaSetting?.carOwnerSplitPercent ?? 50))
    : 0;
  const ownerPercent = storedOwnerPercent / 100;
  
  const carManagementTotalExpenses = isManagementSplit ? totalReimbursedBills + (totalDirectDelivery * mgmtPercent) + (totalCogs * mgmtPercent) : 0;
  const carOwnerTotalExpenses = isManagementSplit ? (totalDirectDelivery * ownerPercent) + (totalCogs * ownerPercent) : 0;
  const totalExpenses = carManagementTotalExpenses + carOwnerTotalExpenses;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent
        className={`bg-card border-border text-foreground !flex flex-col p-0 gap-0 !overflow-hidden
          top-2 translate-y-0 max-h-[calc(100dvh-1rem)]
          sm:top-[50%] sm:translate-y-[-50%] sm:max-h-[90vh]
          ${isManagementSplit ? 'max-w-4xl' : 'max-w-md'}`}
      >
        <DialogHeader className="shrink-0 px-6 pt-6">
          <DialogTitle className="text-foreground text-lg">
            {`Update ${fieldName}`}
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            {isCoHostSplit
              ? isGlaOwned
                ? `Set the Co-Host % for ${monthName} ${year}. Same formula as the Car Management Split.`
                : `Set the Co-Host % for ${monthName} ${year}. GLA's % is the remainder (100 − Co-Host %).`
              : isGlaSplit
              ? isGlaOwned
                ? `Set GLA's % for ${monthName} ${year}. Same formula as the Car Owner Split.`
                : `Set GLA's % for ${monthName} ${year}. The Co-Host's % is the remainder (100 − GLA %).`
              : `Enter the amount for ${fieldName} for ${monthName} ${year}`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4 px-6 flex-1 overflow-y-auto min-h-0">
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
            <Label className="text-muted-foreground text-xs">
              {isPercentField
                ? "Percentage"
                : "Manual Amount"}
            </Label>
            <Input
              type="number"
              value={editingCell.value === 0 ? "" : editingCell.value}
              onChange={(e) =>
                setEditingCell({
                  ...editingCell,
                  value: e.target.value === "" ? 0 : parseFloat(e.target.value) || 0,
                })
              }
              onFocus={(e) => e.target.select()}
              placeholder="0"
              className="bg-card border-border text-foreground text-sm mt-1"
              step={isPercentField ? "1" : "0.01"}
              min={isPercentField ? "0" : undefined}
              max={isPercentField ? "100" : undefined}
              autoFocus
            />
            {isCoHostSplit ? (
              <p className="text-[11px] text-muted-foreground mt-1">
                Co-Host's % (0–100%).{isGlaOwned
                  ? " Uses the same formula as the Car Management Split."
                  : " GLA's share is the remainder."}
              </p>
            ) : isGlaSplit ? (
              <p className="text-[11px] text-muted-foreground mt-1">
                GLA's % (0–100%).{isGlaOwned
                  ? " Uses the same formula as the Car Owner Split."
                  : " The Co-Host's share is set to the remainder."}
              </p>
            ) : !isManagementSplit && (
              <p className="text-[11px] text-muted-foreground mt-1">
                Manually-entered amount. Set to 0 to remove it; the Form Amount is unaffected.
              </p>
            )}
          </div>

          {isPercentField ? (
            <div>
              <Label className="text-muted-foreground text-xs">Inputted Percentage:</Label>
              <Input
                value={`${editingCell.value.toFixed(0)}%`}
                disabled
                className="bg-card border-border text-muted-foreground text-sm mt-1"
              />
            </div>
          ) : (
            <AmountBreakdown
              formAmount={getFormAmount(editingCell.category, editingCell.field, editingCell.month)}
              manualAmount={editingCell.value}
            />
          )}

          {editingCell.field !== "carManagementSplit" && editingCell.field !== "carOwnerSplit" && editingCell.field !== "coHostSplit" && editingCell.field !== "glaSplit" && (
          <div>
            <Label className="text-muted-foreground text-xs">Remarks</Label>
            <Textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Add any notes..."
              className="bg-card border-border text-foreground text-sm min-h-[100px] mt-1"
            />
          </div>
          )}

          {/* All Subcategory Values Display for Management/Owner Split */}
          {isManagementSplit && incomeValues && directDeliveryValues && cogsValues && parkingFeeLaborValues && reimbursedBillsValues && (
            <div className="border-t border-border pt-4 mt-4">
              <Label className="text-muted-foreground text-sm font-semibold mb-3 block">
                All Values for {monthName} {year}
              </Label>
              <div className="max-h-[400px] overflow-y-auto space-y-4 pr-2">
                {/* INCOME */}
                <div>
                  <div className="text-primary text-xs font-semibold mb-2">INCOME</div>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between text-muted-foreground">
                      <span>Income Car Rentals - Turo (Trip Income):</span>
                      <span>${formatAmount(incomeValues.rentalIncome)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Income Delivery:</span>
                      <span>${formatAmount(incomeValues.deliveryIncome)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Income Electric Prepaid:</span>
                      <span>${formatAmount(incomeValues.electricPrepaidIncome)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Income Smoking Fines:</span>
                      <span>${formatAmount(incomeValues.smokingFines)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Income Gas Prepaid:</span>
                      <span>${formatAmount(incomeValues.gasPrepaidIncome)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Income Gas Prepaid (Owner Share):</span>
                      <span>${formatAmount(incomeValues.gasPrepaidOwnerIncome)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Income Ski Racks:</span>
                      <span>${formatAmount(incomeValues.skiRacksIncome)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Income Miles:</span>
                      <span>${formatAmount(incomeValues.milesIncome)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Income Car Seats:</span>
                      <span>${formatAmount(incomeValues.childSeatIncome)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Income Coolers/Camp Chairs:</span>
                      <span>${formatAmount(incomeValues.coolersIncome)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Income Turo Claims & Insurance Payments:</span>
                      <span>${formatAmount(incomeValues.insuranceWreckIncome)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Income Other Turo:</span>
                      <span>${formatAmount(incomeValues.otherIncome)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Income Other Credit:</span>
                      <span>${formatAmount(incomeValues.otherCreditIncome)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Income Guest Cancellation:</span>
                      <span>${formatAmount(incomeValues.guestCancellationIncome)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Income Gas Reimbursed:</span>
                      <span>${formatAmount(incomeValues.gasReimbursementIncome)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Income EV On-Trip Charging Reimbursed:</span>
                      <span>${formatAmount(incomeValues.onTripChargingIncome)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Income EV Post-Trip Charging Reimbursed:</span>
                      <span>${formatAmount(incomeValues.postTripChargingIncome)}</span>
                    </div>
                  </div>
                </div>

                {/* OPERATING EXPENSE (Direct Delivery) */}
                <div>
                  <div className="text-primary text-xs font-semibold mb-2">OPERATING EXPENSE (Direct Delivery)</div>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between text-muted-foreground">
                      <span>Labor - Cleaning:</span>
                      <span>${formatAmount(directDeliveryValues.laborCarCleaning)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Labor - Delivery:</span>
                      <span>${formatAmount(directDeliveryValues.laborDelivery)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Parking Airport Reimbursed:</span>
                      <span>${formatAmount(directDeliveryValues.parkingAirport)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Parking Airport Not Reimbursed:</span>
                      <span>${formatAmount(directDeliveryValues.parkingAirportNotReimbursed)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Parking - Lot:</span>
                      <span>${formatAmount(directDeliveryValues.parkingLot)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Uber/Lyft/Lime:</span>
                      <span>${formatAmount(directDeliveryValues.uberLyftLime)}</span>
                    </div>
                    {dynamicSubcategories.directDelivery.map((subcat) => {
                      const monthValue = subcat.values.find((v: any) => v.month === month);
                      const value = monthValue?.value || 0;
                      return value > 0 ? (
                        <div key={subcat.id} className="flex justify-between text-muted-foreground">
                          <span>{subcat.name}:</span>
                          <span>${formatAmount(value)}</span>
                        </div>
                      ) : null;
                    })}
                    <div className="flex justify-between text-primary font-semibold pt-1 border-t border-border">
                      <span>TOTAL OPERATING EXPENSE (Direct Delivery):</span>
                      <span>${formatAmount(totalDirectDelivery)}</span>
                    </div>
                  </div>
                </div>

                {/* OPERATING EXPENSE (COGS - Per Vehicle) */}
                <div>
                  <div className="text-primary text-xs font-semibold mb-2">OPERATING EXPENSE (COGS - Per Vehicle)</div>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between text-muted-foreground">
                      <span>Auto Body Shop / Wreck:</span>
                      <span>${formatAmount(cogsValues.autoBodyShopWreck)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Alignment:</span>
                      <span>${formatAmount(cogsValues.alignment)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Battery:</span>
                      <span>${formatAmount(cogsValues.battery)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Brakes:</span>
                      <span>${formatAmount(cogsValues.brakes)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Car Payment:</span>
                      <span>${formatAmount(cogsValues.carPayment)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Car Insurance:</span>
                      <span>${formatAmount(cogsValues.carInsurance)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Car Seats:</span>
                      <span>${formatAmount(cogsValues.carSeats)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Cleaning Supplies / Tools:</span>
                      <span>${formatAmount(cogsValues.cleaningSuppliesTools)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Emissions:</span>
                      <span>${formatAmount(cogsValues.emissions)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>GPS System:</span>
                      <span>${formatAmount(cogsValues.gpsSystem)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Key & Fob:</span>
                      <span>${formatAmount(cogsValues.keyFob)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Labor - Cleaning:</span>
                      <span>${formatAmount(cogsValues.laborCleaning)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>License & Registration:</span>
                      <span>${formatAmount(cogsValues.licenseRegistration)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Mechanic:</span>
                      <span>${formatAmount(cogsValues.mechanic)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Oil/Lube:</span>
                      <span>${formatAmount(cogsValues.oilLube)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Parts:</span>
                      <span>${formatAmount(cogsValues.parts)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Ski Racks:</span>
                      <span>${formatAmount(cogsValues.skiRacks)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Tickets & Tolls:</span>
                      <span>${formatAmount(cogsValues.tickets)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Tire Air Station:</span>
                      <span>${formatAmount(cogsValues.tiredAirStation)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Tires:</span>
                      <span>${formatAmount(cogsValues.tires)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Towing / Impound Fees:</span>
                      <span>${formatAmount(cogsValues.towingImpoundFees)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Uber/Lyft/Lime:</span>
                      <span>${formatAmount(cogsValues.uberLyftLime)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Windshield:</span>
                      <span>${formatAmount(cogsValues.windshield)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Wipers:</span>
                      <span>${formatAmount(cogsValues.wipers)}</span>
                    </div>
                    {dynamicSubcategories.cogs.map((subcat) => {
                      const monthValue = subcat.values.find((v: any) => v.month === month);
                      const value = monthValue?.value || 0;
                      return value > 0 ? (
                        <div key={subcat.id} className="flex justify-between text-muted-foreground">
                          <span>{subcat.name}:</span>
                          <span>${formatAmount(value)}</span>
                        </div>
                      ) : null;
                    })}
                    <div className="flex justify-between text-primary font-semibold pt-1 border-t border-border">
                      <span>TOTAL OPERATING EXPENSE (COGS - Per Vehicle):</span>
                      <span>${formatAmount(totalCogs)}</span>
                    </div>
                  </div>
                </div>

                {/* GLA PARKING FEE & LABOR CLEANING */}
                <div>
                  <div className="text-primary text-xs font-semibold mb-2">GLA PARKING FEE & LABOR CLEANING</div>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between text-muted-foreground">
                      <span>GLA Parking Fee:</span>
                      <span>${formatAmount(parkingFeeLaborValues.glaParkingFee)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Labor - Cleaning:</span>
                      <span>${formatAmount(parkingFeeLaborValues.laborCleaning)}</span>
                    </div>
                    {dynamicSubcategories.parkingFeeLabor.map((subcat) => {
                      const monthValue = subcat.values.find((v: any) => v.month === month);
                      const value = monthValue?.value || 0;
                      return value > 0 ? (
                        <div key={subcat.id} className="flex justify-between text-muted-foreground">
                          <span>{subcat.name}:</span>
                          <span>${formatAmount(value)}</span>
                        </div>
                      ) : null;
                    })}
                    <div className="flex justify-between text-primary font-semibold pt-1 border-t border-border">
                      <span>Total Parking Fee & Labor Cleaning:</span>
                      <span>${formatAmount(totalParkingFeeLabor)}</span>
                    </div>
                  </div>
                </div>

                {/* REIMBURSE AND NON-REIMBURSE BILLS */}
                <div>
                  <div className="text-primary text-xs font-semibold mb-2">REIMBURSE AND NON-REIMBURSE BILLS</div>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between text-muted-foreground">
                      <span>Expenses Electric - Reimbursed:</span>
                      <span>${formatAmount(reimbursedBillsValues.electricReimbursed)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Expenses Electric - Not Reimbursed:</span>
                      <span>${formatAmount(reimbursedBillsValues.electricNotReimbursed)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Expenses Gas – Charged to Guest:</span>
                      <span>${formatAmount(reimbursedBillsValues.gasReimbursed)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Expenses Gas – Not Charged to Guest:</span>
                      <span>${formatAmount(reimbursedBillsValues.gasNotReimbursed)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Expenses Gas - Service Run:</span>
                      <span>${formatAmount(reimbursedBillsValues.gasServiceRun)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Expenses Parking Airport:</span>
                      <span>${formatAmount(reimbursedBillsValues.parkingAirport)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Expenses Uber/Lyft/Lime - Not Reimbursed:</span>
                      <span>${formatAmount(reimbursedBillsValues.uberLyftLimeNotReimbursed)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Expenses Uber/Lyft/Lime - Reimbursed:</span>
                      <span>${formatAmount(reimbursedBillsValues.uberLyftLimeReimbursed)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Expenses Towing/Impound Fees - Not Reimbursed:</span>
                      <span>${formatAmount(reimbursedBillsValues.towingImpoundFeesNotReimbursed)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Expenses Oil/Lube - Not Reimbursed:</span>
                      <span>${formatAmount(reimbursedBillsValues.oilLubeNotReimbursed)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Expenses Credit to Car Owner:</span>
                      <span>${formatAmount(reimbursedBillsValues.creditToCarOwner)}</span>
                    </div>
                    {dynamicSubcategories.reimbursedBills.map((subcat) => {
                      const monthValue = subcat.values.find((v: any) => v.month === month);
                      const value = monthValue?.value || 0;
                      return value > 0 ? (
                        <div key={subcat.id} className="flex justify-between text-muted-foreground">
                          <span>{subcat.name}:</span>
                          <span>${formatAmount(value)}</span>
                        </div>
                      ) : null;
                    })}
                    <div className="flex justify-between text-primary font-semibold pt-1 border-t border-border">
                      <span>TOTAL REIMBURSE AND NON-REIMBURSE BILLS:</span>
                      <span>${formatAmount(totalReimbursedBills)}</span>
                    </div>
                  </div>
                </div>

                {/* Total Expenses */}
                <div>
                  <div className="text-primary text-xs font-semibold mb-2">TOTAL EXPENSES</div>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between text-muted-foreground">
                      <span>Car Management Total Expenses:</span>
                      <span>${formatAmount(carManagementTotalExpenses)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Car Owner Total Expenses:</span>
                      <span>${formatAmount(carOwnerTotalExpenses)}</span>
                    </div>
                    <div className="flex justify-between text-primary font-semibold pt-1 border-t border-border">
                      <span>Total Expenses:</span>
                      <span>${formatAmount(totalExpenses)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {!isPercentField && (
            <>
              <FormReceiptInModal carId={carId} year={year} editingCell={editingCell} isOpen={isOpen} />

              <ReceiptUploadZone
                inputId="receipt-upload-income"
                imageFiles={imageFiles}
                existingImages={existingImages}
                isLoadingImages={isLoadingImages}
                fileInputRef={fileInputRef}
                onFileChange={handleFileChange}
                onFilesDropped={handleFilesDropped}
                onRemoveNew={handleRemoveImage}
                onRemoveExisting={handleRemoveExistingImage}
              />
            </>
          )}
        </div>

        <DialogFooter className="flex gap-2 shrink-0 px-6 pb-6 pt-2 border-t border-border bg-card">
          <Button
            onClick={handleClose}
            variant="outline"
            className="flex-1 border-border text-muted-foreground hover:text-foreground hover:bg-muted"
          >
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={isSaving || (isUploading && !isPercentField)}
            className="flex-1 bg-primary text-primary-foreground hover:bg-primary/80"
          >
            {isSaving || (isUploading && !isPercentField)
              ? "Saving..."
              : isPercentField
              ? "Save"
              : `Save${imageFiles.length > 0 ? ` & Upload ${imageFiles.length} Image${imageFiles.length > 1 ? 's' : ''}` : ''}`
            }
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
