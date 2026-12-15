// Modal for REIMBURSE AND NON-REIMBURSE BILLS category
import React, { useState, useEffect } from "react";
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

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default function ModalEditReimbursedBills() {
  const { editingCell, setEditingCell, updateCell, saveChanges, isSaving, year, carId, getFormAmount } = useIncomeExpense();
  const [remarks, setRemarks] = useState("");
  // The remark as loaded, so Save only posts one that actually changed.
  const [savedRemarks, setSavedRemarks] = useState("");

  const monthName = editingCell ? MONTHS[editingCell.month - 1] : "";
  const isOpen = !!editingCell && editingCell.category === "reimbursedBills";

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

  // Load remarks when the modal opens for a cell. Keyed on the cell, not the
  // whole editingCell object: that object changes on every Amount keystroke,
  // which re-fetched and overwrote a remark the user was typing.
  useEffect(() => {
    if (isOpen && editingCell) {
      const loadRemarks = async () => {
        try {
          const response = await fetch(
            buildApiUrl(`/api/income-expense/remarks?carId=${carId}&year=${year}&month=${editingCell.month}&category=${editingCell.category}&field=${editingCell.field}`),
            { credentials: "include" }
          );
          if (response.ok) {
            const data = await response.json();
            setRemarks(data.remarks || ""); setSavedRemarks(data.remarks || "");
          }
        } catch (error) {
          // Failed to load remarks
        }
      };
      loadRemarks();
    }
  }, [isOpen, editingCell?.category, editingCell?.field, editingCell?.month, carId, year]);

  const handleClose = () => {
    setEditingCell(null);
    setRemarks(""); setSavedRemarks("");
    resetImages();
  };

  const handleSave = async () => {
    if (!editingCell) return;
    // Only post a remark the user actually changed. Posting an unchanged
    // (usually empty) remark on every Save was an extra request that, when
    // it failed, aborted the amount save too.
    const remarksChanged = remarks.trim() !== savedRemarks.trim();
    
    try {
      // Save remarks
      if (remarksChanged) await fetch(buildApiUrl("/api/income-expense/remarks"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          carId,
          year: parseInt(year),
          month: editingCell.month,
          category: editingCell.category,
          field: editingCell.field,
          remarks: remarks.trim(),
        }),
      });

      // Upload images first if there are any new ones
      if (imageFiles.length > 0) {
        await uploadImages();
      }
    
    // Save the change immediately, passing it directly to saveChanges
    saveChanges({
      category: editingCell.category,
      field: editingCell.field,
      month: editingCell.month,
      value: editingCell.value,
    });
    } catch (error) {
      // Error already handled in uploadImages or fetch
      console.error("Error saving:", error);
    }
  };

  if (!editingCell || editingCell.category !== "reimbursedBills") return null;

  const fieldNames: { [key: string]: string } = {
    electricReimbursed: "Expenses Electric - Reimbursed",
    electricNotReimbursed: "Expenses Electric - Not Reimbursed",
    gasReimbursed: "Expenses Gas – Charged to Guest",
    gasNotReimbursed: "Expenses Gas – Not Charged to Guest",
    gasServiceRun: "Expenses Gas - Service Run",
    parkingAirport: "Expenses Parking Airport",
    uberLyftLimeNotReimbursed: "Expenses Uber/Lyft/Lime - Not Reimbursed (added)",
    uberLyftLimeReimbursed: "Expenses Uber/Lyft/Lime - Reimbursed (added)",
    towingImpoundFeesNotReimbursed: "Expenses Towing/Impound Fees - Not Reimbursed",
    oilLubeNotReimbursed: "Expenses Oil/Lube - Not Reimbursed",
    creditToCarOwner: "Expenses Credit to Car Owner",
  };

  const fieldName = fieldNames[editingCell.field] || editingCell.field;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="bg-card border-border text-foreground max-w-md">
        <DialogHeader>
          <DialogTitle className="text-foreground text-lg">
            Update Reimbursed Bills
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Enter reimbursed and non-reimbursed expenses for {monthName} {year}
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
              value={editingCell.value === 0 ? "" : editingCell.value}
              onChange={(e) =>
                setEditingCell({
                  ...editingCell,
                  value: e.target.value === "" ? 0 : parseFloat(e.target.value) || 0,
                })
              }
              onFocus={(e) => e.target.select()}
              className="bg-card border-border text-foreground text-sm mt-1"
              step="0.01"
              placeholder="0"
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

          <div>
            <Label className="text-muted-foreground text-xs">Remarks</Label>
            <Textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Add any notes..."
              className="bg-card border-border text-foreground text-sm min-h-[80px] mt-1"
            />
          </div>

          {/* Receipt uploaded through Forms — visible in Income and Expenses area per client requirement */}
          <FormReceiptInModal carId={carId} year={year} editingCell={editingCell} isOpen={isOpen} />

          <ReceiptUploadZone
            inputId="receipt-upload-reimbursed"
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
            {isSaving || isUploading ? "Saving..." : `Save${imageFiles.length > 0 ? ` & Upload ${imageFiles.length} Image${imageFiles.length > 1 ? 's' : ''}` : ''}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
