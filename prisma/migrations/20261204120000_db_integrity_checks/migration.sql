-- Phase 3a: database CHECK constraints (docs/SECURITY_HARDENING_PLAN.md).
--
-- Mirrors the server-side Zod rules in src/lib/validation/* so that a bug, a script or a
-- direct DB write cannot store a negative amount/quantity, an out-of-range month/percentage,
-- an impossible GPS coordinate, inverted leave dates, or a commercial sale whose amount is
-- not qty x rate.
--
-- Each constraint is added NOT VALID (enforced for every new INSERT/UPDATE immediately,
-- without scanning old rows) and then validated against existing rows. If existing rows
-- violate a constraint, it stays NOT VALID and a WARNING names it, instead of blocking the
-- deploy. List and count the offending rows with:  npm run db:integrity
-- then fix the rows and run:  ALTER TABLE "<table>" VALIDATE CONSTRAINT "<name>";
--
-- Signed columns (balances, variances, derived stock snapshots) are intentionally excluded.
-- Prisma does not manage CHECK constraints, so later `prisma migrate dev` runs leave them alone.
-- Generated (204 constraints).

ALTER TABLE "Agency" ADD CONSTRAINT "chk_Agency_maxUsers_nonneg" CHECK ("maxUsers" >= 0) NOT VALID;
ALTER TABLE "AgencySubscription" ADD CONSTRAINT "chk_AgencySubscription_amount_nonneg" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "Attendance" ADD CONSTRAINT "chk_Attendance_punchInLat_range" CHECK ("punchInLat" BETWEEN -90 AND 90) NOT VALID;
ALTER TABLE "Attendance" ADD CONSTRAINT "chk_Attendance_punchInLng_range" CHECK ("punchInLng" BETWEEN -180 AND 180) NOT VALID;
ALTER TABLE "Attendance" ADD CONSTRAINT "chk_Attendance_punchOutLat_range" CHECK ("punchOutLat" BETWEEN -90 AND 90) NOT VALID;
ALTER TABLE "Attendance" ADD CONSTRAINT "chk_Attendance_punchOutLng_range" CHECK ("punchOutLng" BETWEEN -180 AND 180) NOT VALID;
ALTER TABLE "CashfreeTransaction" ADD CONSTRAINT "chk_CashfreeTransaction_amount_nonneg" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "CashierVerificationReport" ADD CONSTRAINT "chk_CashierVerificationReport_excessAmount_nonneg" CHECK ("excessAmount" >= 0) NOT VALID;
ALTER TABLE "CashierVerificationReport" ADD CONSTRAINT "chk_CashierVerificationReport_grandVerifiedTotal_nonneg" CHECK ("grandVerifiedTotal" >= 0) NOT VALID;
ALTER TABLE "CashierVerificationReport" ADD CONSTRAINT "chk_CashierVerificationReport_officeCashTotal_nonneg" CHECK ("officeCashTotal" >= 0) NOT VALID;
ALTER TABLE "CashierVerificationReport" ADD CONSTRAINT "chk_CashierVerificationReport_officeCreditTotal_nonneg" CHECK ("officeCreditTotal" >= 0) NOT VALID;
ALTER TABLE "CashierVerificationReport" ADD CONSTRAINT "chk_CashierVerificationReport_officeOnlineTotal_nonneg" CHECK ("officeOnlineTotal" >= 0) NOT VALID;
ALTER TABLE "CashierVerificationReport" ADD CONSTRAINT "chk_CashierVerificationReport_shortageAmount_nonneg" CHECK ("shortageAmount" >= 0) NOT VALID;
ALTER TABLE "CashierVerificationReport" ADD CONSTRAINT "chk_CashierVerificationReport_verifiedCashOnHand_nonneg" CHECK ("verifiedCashOnHand" >= 0) NOT VALID;
ALTER TABLE "CashierVerificationReport" ADD CONSTRAINT "chk_CashierVerificationReport_verifiedOnlineTotal_nonneg" CHECK ("verifiedOnlineTotal" >= 0) NOT VALID;
ALTER TABLE "CashierVerificationReport" ADD CONSTRAINT "chk_CashierVerificationReport_verifiedPendingTotal_nonneg" CHECK ("verifiedPendingTotal" >= 0) NOT VALID;
ALTER TABLE "CashierVerificationReport" ADD CONSTRAINT "chk_CashierVerificationReport_verifiedUdhariTotal_nonneg" CHECK ("verifiedUdhariTotal" >= 0) NOT VALID;
ALTER TABLE "ChequeRegister" ADD CONSTRAINT "chk_ChequeRegister_amount_nonneg" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "CommercialSale" ADD CONSTRAINT "chk_CommercialSale_amount_nonneg" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "CommercialSale" ADD CONSTRAINT "chk_CommercialSale_cashCollected_nonneg" CHECK ("cashCollected" >= 0) NOT VALID;
ALTER TABLE "CommercialSale" ADD CONSTRAINT "chk_CommercialSale_qty_nonneg" CHECK ("qty" >= 0) NOT VALID;
ALTER TABLE "CommercialSale" ADD CONSTRAINT "chk_CommercialSale_rate_nonneg" CHECK ("rate" >= 0) NOT VALID;
ALTER TABLE "CompanyPayment" ADD CONSTRAINT "chk_CompanyPayment_amount_nonneg" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "CompanyPayment" ADD CONSTRAINT "chk_CompanyPayment_qtyCylinders_nonneg" CHECK ("qtyCylinders" >= 0) NOT VALID;
ALTER TABLE "CreditLedgerEntry" ADD CONSTRAINT "chk_CreditLedgerEntry_amount_nonneg" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "CylinderClosing" ADD CONSTRAINT "chk_CylinderClosing_totalDamaged_nonneg" CHECK ("totalDamaged" >= 0) NOT VALID;
ALTER TABLE "CylinderClosing" ADD CONSTRAINT "chk_CylinderClosing_totalDelivered_nonneg" CHECK ("totalDelivered" >= 0) NOT VALID;
ALTER TABLE "CylinderClosing" ADD CONSTRAINT "chk_CylinderClosing_totalEmptyReturned_nonneg" CHECK ("totalEmptyReturned" >= 0) NOT VALID;
ALTER TABLE "CylinderClosing" ADD CONSTRAINT "chk_CylinderClosing_totalFilledReturned_nonneg" CHECK ("totalFilledReturned" >= 0) NOT VALID;
ALTER TABLE "CylinderClosing" ADD CONSTRAINT "chk_CylinderClosing_totalLoaded_nonneg" CHECK ("totalLoaded" >= 0) NOT VALID;
ALTER TABLE "CylinderClosing" ADD CONSTRAINT "chk_CylinderClosing_totalPending_nonneg" CHECK ("totalPending" >= 0) NOT VALID;
ALTER TABLE "CylinderClosing" ADD CONSTRAINT "chk_CylinderClosing_tripNumber_nonneg" CHECK ("tripNumber" >= 0) NOT VALID;
ALTER TABLE "CylinderClosingItem" ADD CONSTRAINT "chk_CylinderClosingItem_damagedQty_nonneg" CHECK ("damagedQty" >= 0) NOT VALID;
ALTER TABLE "CylinderClosingItem" ADD CONSTRAINT "chk_CylinderClosingItem_deliveredQty_nonneg" CHECK ("deliveredQty" >= 0) NOT VALID;
ALTER TABLE "CylinderClosingItem" ADD CONSTRAINT "chk_CylinderClosingItem_emptyReturnQty_nonneg" CHECK ("emptyReturnQty" >= 0) NOT VALID;
ALTER TABLE "CylinderClosingItem" ADD CONSTRAINT "chk_CylinderClosingItem_expectedEmptyQty_nonneg" CHECK ("expectedEmptyQty" >= 0) NOT VALID;
ALTER TABLE "CylinderClosingItem" ADD CONSTRAINT "chk_CylinderClosingItem_filledReturnQty_nonneg" CHECK ("filledReturnQty" >= 0) NOT VALID;
ALTER TABLE "CylinderClosingItem" ADD CONSTRAINT "chk_CylinderClosingItem_finalDamagedQty_nonneg" CHECK ("finalDamagedQty" >= 0) NOT VALID;
ALTER TABLE "CylinderClosingItem" ADD CONSTRAINT "chk_CylinderClosingItem_finalEmptyQty_nonneg" CHECK ("finalEmptyQty" >= 0) NOT VALID;
ALTER TABLE "CylinderClosingItem" ADD CONSTRAINT "chk_CylinderClosingItem_finalFilledQty_nonneg" CHECK ("finalFilledQty" >= 0) NOT VALID;
ALTER TABLE "CylinderClosingItem" ADD CONSTRAINT "chk_CylinderClosingItem_loadedQty_nonneg" CHECK ("loadedQty" >= 0) NOT VALID;
ALTER TABLE "CylinderClosingItem" ADD CONSTRAINT "chk_CylinderClosingItem_pendingQty_nonneg" CHECK ("pendingQty" >= 0) NOT VALID;
ALTER TABLE "CylinderClosingItem" ADD CONSTRAINT "chk_CylinderClosingItem_verifiedDamagedQty_nonneg" CHECK ("verifiedDamagedQty" >= 0) NOT VALID;
ALTER TABLE "CylinderClosingItem" ADD CONSTRAINT "chk_CylinderClosingItem_verifiedEmptyQty_nonneg" CHECK ("verifiedEmptyQty" >= 0) NOT VALID;
ALTER TABLE "CylinderClosingItem" ADD CONSTRAINT "chk_CylinderClosingItem_verifiedFilledQty_nonneg" CHECK ("verifiedFilledQty" >= 0) NOT VALID;
ALTER TABLE "DailyCashReconciliation" ADD CONSTRAINT "chk_DailyCashReconciliation_cashDeposited_nonneg" CHECK ("cashDeposited" >= 0) NOT VALID;
ALTER TABLE "DailyCashReconciliation" ADD CONSTRAINT "chk_DailyCashReconciliation_cashExpenses_nonneg" CHECK ("cashExpenses" >= 0) NOT VALID;
ALTER TABLE "DailyCashReconciliation" ADD CONSTRAINT "chk_DailyCashReconciliation_cashFromDeliveries_nonneg" CHECK ("cashFromDeliveries" >= 0) NOT VALID;
ALTER TABLE "DailyCashReconciliation" ADD CONSTRAINT "chk_DailyCashReconciliation_cashFromOffice_nonneg" CHECK ("cashFromOffice" >= 0) NOT VALID;
ALTER TABLE "DailyCashReconciliation" ADD CONSTRAINT "chk_DailyCashReconciliation_cashSalaries_nonneg" CHECK ("cashSalaries" >= 0) NOT VALID;
ALTER TABLE "DailyClosing" ADD CONSTRAINT "chk_DailyClosing_cashOnHand_nonneg" CHECK ("cashOnHand" >= 0) NOT VALID;
ALTER TABLE "DailyClosing" ADD CONSTRAINT "chk_DailyClosing_excessAmount_nonneg" CHECK ("excessAmount" >= 0) NOT VALID;
ALTER TABLE "DailyClosing" ADD CONSTRAINT "chk_DailyClosing_grandExpected_nonneg" CHECK ("grandExpected" >= 0) NOT VALID;
ALTER TABLE "DailyClosing" ADD CONSTRAINT "chk_DailyClosing_kmBasedExtra_nonneg" CHECK ("kmBasedExtra" >= 0) NOT VALID;
ALTER TABLE "DailyClosing" ADD CONSTRAINT "chk_DailyClosing_pendingAmount_nonneg" CHECK ("pendingAmount" >= 0) NOT VALID;
ALTER TABLE "DailyClosing" ADD CONSTRAINT "chk_DailyClosing_pendingDeliveries_nonneg" CHECK ("pendingDeliveries" >= 0) NOT VALID;
ALTER TABLE "DailyClosing" ADD CONSTRAINT "chk_DailyClosing_returnedCylinders_nonneg" CHECK ("returnedCylinders" >= 0) NOT VALID;
ALTER TABLE "DailyClosing" ADD CONSTRAINT "chk_DailyClosing_shortageAmount_nonneg" CHECK ("shortageAmount" >= 0) NOT VALID;
ALTER TABLE "DailyClosing" ADD CONSTRAINT "chk_DailyClosing_totalCashCollected_nonneg" CHECK ("totalCashCollected" >= 0) NOT VALID;
ALTER TABLE "DailyClosing" ADD CONSTRAINT "chk_DailyClosing_totalCollection_nonneg" CHECK ("totalCollection" >= 0) NOT VALID;
ALTER TABLE "DailyClosing" ADD CONSTRAINT "chk_DailyClosing_totalDeliveries_nonneg" CHECK ("totalDeliveries" >= 0) NOT VALID;
ALTER TABLE "DailyClosing" ADD CONSTRAINT "chk_DailyClosing_totalOnlinePayment_nonneg" CHECK ("totalOnlinePayment" >= 0) NOT VALID;
ALTER TABLE "DailyClosing" ADD CONSTRAINT "chk_DailyClosing_totalUdhari_nonneg" CHECK ("totalUdhari" >= 0) NOT VALID;
ALTER TABLE "DailyClosingEmployee" ADD CONSTRAINT "chk_DailyClosingEmployee_actualCashGiven_nonneg" CHECK ("actualCashGiven" >= 0) NOT VALID;
ALTER TABLE "DailyClosingEmployee" ADD CONSTRAINT "chk_DailyClosingEmployee_cashCollected_nonneg" CHECK ("cashCollected" >= 0) NOT VALID;
ALTER TABLE "DailyClosingEmployee" ADD CONSTRAINT "chk_DailyClosingEmployee_excessAmount_nonneg" CHECK ("excessAmount" >= 0) NOT VALID;
ALTER TABLE "DailyClosingEmployee" ADD CONSTRAINT "chk_DailyClosingEmployee_expectedTotal_nonneg" CHECK ("expectedTotal" >= 0) NOT VALID;
ALTER TABLE "DailyClosingEmployee" ADD CONSTRAINT "chk_DailyClosingEmployee_kmBasedExtra_nonneg" CHECK ("kmBasedExtra" >= 0) NOT VALID;
ALTER TABLE "DailyClosingEmployee" ADD CONSTRAINT "chk_DailyClosingEmployee_onlineAmount_nonneg" CHECK ("onlineAmount" >= 0) NOT VALID;
ALTER TABLE "DailyClosingEmployee" ADD CONSTRAINT "chk_DailyClosingEmployee_pendingAmount_nonneg" CHECK ("pendingAmount" >= 0) NOT VALID;
ALTER TABLE "DailyClosingEmployee" ADD CONSTRAINT "chk_DailyClosingEmployee_pendingQty_nonneg" CHECK ("pendingQty" >= 0) NOT VALID;
ALTER TABLE "DailyClosingEmployee" ADD CONSTRAINT "chk_DailyClosingEmployee_returnedQty_nonneg" CHECK ("returnedQty" >= 0) NOT VALID;
ALTER TABLE "DailyClosingEmployee" ADD CONSTRAINT "chk_DailyClosingEmployee_shortageAmount_nonneg" CHECK ("shortageAmount" >= 0) NOT VALID;
ALTER TABLE "DailyClosingEmployee" ADD CONSTRAINT "chk_DailyClosingEmployee_totalDelivered_nonneg" CHECK ("totalDelivered" >= 0) NOT VALID;
ALTER TABLE "DailyClosingEmployee" ADD CONSTRAINT "chk_DailyClosingEmployee_udhariAmount_nonneg" CHECK ("udhariAmount" >= 0) NOT VALID;
ALTER TABLE "DeliveryCountRequest" ADD CONSTRAINT "chk_DeliveryCountRequest_fuelAmount_nonneg" CHECK ("fuelAmount" >= 0) NOT VALID;
ALTER TABLE "DeliveryCountRequest" ADD CONSTRAINT "chk_DeliveryCountRequest_fuelLitres_nonneg" CHECK ("fuelLitres" >= 0) NOT VALID;
ALTER TABLE "DeliveryCountRequest" ADD CONSTRAINT "chk_DeliveryCountRequest_totalLoaded_nonneg" CHECK ("totalLoaded" >= 0) NOT VALID;
ALTER TABLE "DeliveryCountRequest" ADD CONSTRAINT "chk_DeliveryCountRequest_totalRequested_nonneg" CHECK ("totalRequested" >= 0) NOT VALID;
ALTER TABLE "DeliveryCountRequest" ADD CONSTRAINT "chk_DeliveryCountRequest_tripNumber_nonneg" CHECK ("tripNumber" >= 0) NOT VALID;
ALTER TABLE "DeliveryPhotoBackup" ADD CONSTRAINT "chk_DeliveryPhotoBackup_copiedPhotos_nonneg" CHECK ("copiedPhotos" >= 0) NOT VALID;
ALTER TABLE "DeliveryPhotoBackup" ADD CONSTRAINT "chk_DeliveryPhotoBackup_driveCopiedPhotos_nonneg" CHECK ("driveCopiedPhotos" >= 0) NOT VALID;
ALTER TABLE "DeliveryPhotoBackup" ADD CONSTRAINT "chk_DeliveryPhotoBackup_driveFailedPhotos_nonneg" CHECK ("driveFailedPhotos" >= 0) NOT VALID;
ALTER TABLE "DeliveryPhotoBackup" ADD CONSTRAINT "chk_DeliveryPhotoBackup_driveSkippedPhotos_nonneg" CHECK ("driveSkippedPhotos" >= 0) NOT VALID;
ALTER TABLE "DeliveryPhotoBackup" ADD CONSTRAINT "chk_DeliveryPhotoBackup_failedPhotos_nonneg" CHECK ("failedPhotos" >= 0) NOT VALID;
ALTER TABLE "DeliveryPhotoBackup" ADD CONSTRAINT "chk_DeliveryPhotoBackup_skippedPhotos_nonneg" CHECK ("skippedPhotos" >= 0) NOT VALID;
ALTER TABLE "DeliveryPhotoBackup" ADD CONSTRAINT "chk_DeliveryPhotoBackup_totalPhotos_nonneg" CHECK ("totalPhotos" >= 0) NOT VALID;
ALTER TABLE "DeliveryRecord" ADD CONSTRAINT "chk_DeliveryRecord_cashCollected_nonneg" CHECK ("cashCollected" >= 0) NOT VALID;
ALTER TABLE "DeliveryRecord" ADD CONSTRAINT "chk_DeliveryRecord_creditAmount_nonneg" CHECK ("creditAmount" >= 0) NOT VALID;
ALTER TABLE "DeliveryRecord" ADD CONSTRAINT "chk_DeliveryRecord_deliveredQty_nonneg" CHECK ("deliveredQty" >= 0) NOT VALID;
ALTER TABLE "DeliveryRecord" ADD CONSTRAINT "chk_DeliveryRecord_deliveryAccuracy_nonneg" CHECK ("deliveryAccuracy" >= 0) NOT VALID;
ALTER TABLE "DeliveryRecord" ADD CONSTRAINT "chk_DeliveryRecord_deliveryLat_range" CHECK ("deliveryLat" BETWEEN -90 AND 90) NOT VALID;
ALTER TABLE "DeliveryRecord" ADD CONSTRAINT "chk_DeliveryRecord_deliveryLng_range" CHECK ("deliveryLng" BETWEEN -180 AND 180) NOT VALID;
ALTER TABLE "DeliveryRecord" ADD CONSTRAINT "chk_DeliveryRecord_extraCharges_nonneg" CHECK ("extraCharges" >= 0) NOT VALID;
ALTER TABLE "DeliveryRecord" ADD CONSTRAINT "chk_DeliveryRecord_pendingAmount_nonneg" CHECK ("pendingAmount" >= 0) NOT VALID;
ALTER TABLE "DeliveryRecord" ADD CONSTRAINT "chk_DeliveryRecord_pendingQty_nonneg" CHECK ("pendingQty" >= 0) NOT VALID;
ALTER TABLE "DeliveryRecord" ADD CONSTRAINT "chk_DeliveryRecord_returnedQty_nonneg" CHECK ("returnedQty" >= 0) NOT VALID;
ALTER TABLE "DeliveryTarget" ADD CONSTRAINT "chk_DeliveryTarget_achievedQty_nonneg" CHECK ("achievedQty" >= 0) NOT VALID;
ALTER TABLE "DeliveryTarget" ADD CONSTRAINT "chk_DeliveryTarget_month_nonneg" CHECK ("month" >= 0) NOT VALID;
ALTER TABLE "DeliveryTarget" ADD CONSTRAINT "chk_DeliveryTarget_targetQty_nonneg" CHECK ("targetQty" >= 0) NOT VALID;
ALTER TABLE "DeliveryTarget" ADD CONSTRAINT "chk_DeliveryTarget_year_nonneg" CHECK ("year" >= 0) NOT VALID;
ALTER TABLE "EmiPayment" ADD CONSTRAINT "chk_EmiPayment_amount_nonneg" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "EmiPayment" ADD CONSTRAINT "chk_EmiPayment_penaltyAmt_nonneg" CHECK ("penaltyAmt" >= 0) NOT VALID;
ALTER TABLE "EmployeeExpense" ADD CONSTRAINT "chk_EmployeeExpense_amount_nonneg" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "EmployeeSalaryProfile" ADD CONSTRAINT "chk_EmployeeSalaryProfile_monthlySalary_nonneg" CHECK ("monthlySalary" >= 0) NOT VALID;
ALTER TABLE "Expense" ADD CONSTRAINT "chk_Expense_amount_nonneg" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "ExpenseCategory" ADD CONSTRAINT "chk_ExpenseCategory_monthlyBudget_nonneg" CHECK ("monthlyBudget" >= 0) NOT VALID;
ALTER TABLE "FdLoanRecord" ADD CONSTRAINT "chk_FdLoanRecord_currentValue_nonneg" CHECK ("currentValue" >= 0) NOT VALID;
ALTER TABLE "FdLoanRecord" ADD CONSTRAINT "chk_FdLoanRecord_emiAmount_nonneg" CHECK ("emiAmount" >= 0) NOT VALID;
ALTER TABLE "FdLoanRecord" ADD CONSTRAINT "chk_FdLoanRecord_emiDay_nonneg" CHECK ("emiDay" >= 0) NOT VALID;
ALTER TABLE "FdLoanRecord" ADD CONSTRAINT "chk_FdLoanRecord_interestRate_nonneg" CHECK ("interestRate" >= 0) NOT VALID;
ALTER TABLE "FdLoanRecord" ADD CONSTRAINT "chk_FdLoanRecord_principalAmount_nonneg" CHECK ("principalAmount" >= 0) NOT VALID;
ALTER TABLE "GodownDayEndReport" ADD CONSTRAINT "chk_GodownDayEndReport_godownEmptyTotal_nonneg" CHECK ("godownEmptyTotal" >= 0) NOT VALID;
ALTER TABLE "GodownDayEndReport" ADD CONSTRAINT "chk_GodownDayEndReport_godownFilledTotal_nonneg" CHECK ("godownFilledTotal" >= 0) NOT VALID;
ALTER TABLE "GodownDayEndReport" ADD CONSTRAINT "chk_GodownDayEndReport_otherEmptyTotal_nonneg" CHECK ("otherEmptyTotal" >= 0) NOT VALID;
ALTER TABLE "GodownDayEndReport" ADD CONSTRAINT "chk_GodownDayEndReport_otherFilledTotal_nonneg" CHECK ("otherFilledTotal" >= 0) NOT VALID;
ALTER TABLE "GodownDayEndReport" ADD CONSTRAINT "chk_GodownDayEndReport_totalDeclaredDamaged_nonneg" CHECK ("totalDeclaredDamaged" >= 0) NOT VALID;
ALTER TABLE "GodownDayEndReport" ADD CONSTRAINT "chk_GodownDayEndReport_totalDeclaredEmpty_nonneg" CHECK ("totalDeclaredEmpty" >= 0) NOT VALID;
ALTER TABLE "GodownDayEndReport" ADD CONSTRAINT "chk_GodownDayEndReport_totalDeclaredFilled_nonneg" CHECK ("totalDeclaredFilled" >= 0) NOT VALID;
ALTER TABLE "GodownDayEndReport" ADD CONSTRAINT "chk_GodownDayEndReport_vehicleEmptyTotal_nonneg" CHECK ("vehicleEmptyTotal" >= 0) NOT VALID;
ALTER TABLE "GodownDayEndReport" ADD CONSTRAINT "chk_GodownDayEndReport_vehicleFilledTotal_nonneg" CHECK ("vehicleFilledTotal" >= 0) NOT VALID;
ALTER TABLE "GodownInventory" ADD CONSTRAINT "chk_GodownInventory_qty_nonneg" CHECK ("qty" >= 0) NOT VALID;
ALTER TABLE "GodownInventory" ADD CONSTRAINT "chk_GodownInventory_recordAccuracy_nonneg" CHECK ("recordAccuracy" >= 0) NOT VALID;
ALTER TABLE "GodownInventory" ADD CONSTRAINT "chk_GodownInventory_recordLat_range" CHECK ("recordLat" BETWEEN -90 AND 90) NOT VALID;
ALTER TABLE "GodownInventory" ADD CONSTRAINT "chk_GodownInventory_recordLng_range" CHECK ("recordLng" BETWEEN -180 AND 180) NOT VALID;
ALTER TABLE "GodownRecord" ADD CONSTRAINT "chk_GodownRecord_emptyCylindersReturned_nonneg" CHECK ("emptyCylindersReturned" >= 0) NOT VALID;
ALTER TABLE "GodownRecord" ADD CONSTRAINT "chk_GodownRecord_entryAccuracy_nonneg" CHECK ("entryAccuracy" >= 0) NOT VALID;
ALTER TABLE "GodownRecord" ADD CONSTRAINT "chk_GodownRecord_entryLat_range" CHECK ("entryLat" BETWEEN -90 AND 90) NOT VALID;
ALTER TABLE "GodownRecord" ADD CONSTRAINT "chk_GodownRecord_entryLng_range" CHECK ("entryLng" BETWEEN -180 AND 180) NOT VALID;
ALTER TABLE "GodownRecord" ADD CONSTRAINT "chk_GodownRecord_exitAccuracy_nonneg" CHECK ("exitAccuracy" >= 0) NOT VALID;
ALTER TABLE "GodownRecord" ADD CONSTRAINT "chk_GodownRecord_exitLat_range" CHECK ("exitLat" BETWEEN -90 AND 90) NOT VALID;
ALTER TABLE "GodownRecord" ADD CONSTRAINT "chk_GodownRecord_exitLng_range" CHECK ("exitLng" BETWEEN -180 AND 180) NOT VALID;
ALTER TABLE "GodownRecord" ADD CONSTRAINT "chk_GodownRecord_filledCylindersReceived_nonneg" CHECK ("filledCylindersReceived" >= 0) NOT VALID;
ALTER TABLE "GstInvoice" ADD CONSTRAINT "chk_GstInvoice_gstAmount_nonneg" CHECK ("gstAmount" >= 0) NOT VALID;
ALTER TABLE "GstInvoice" ADD CONSTRAINT "chk_GstInvoice_subtotal_nonneg" CHECK ("subtotal" >= 0) NOT VALID;
ALTER TABLE "GstInvoice" ADD CONSTRAINT "chk_GstInvoice_total_nonneg" CHECK ("total" >= 0) NOT VALID;
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "chk_LeaveRequest_totalDays_nonneg" CHECK ("totalDays" >= 0) NOT VALID;
ALTER TABLE "OfficeTransaction" ADD CONSTRAINT "chk_OfficeTransaction_amount_nonneg" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "OfficeTransaction" ADD CONSTRAINT "chk_OfficeTransaction_qty_nonneg" CHECK ("qty" >= 0) NOT VALID;
ALTER TABLE "OfficeTransaction" ADD CONSTRAINT "chk_OfficeTransaction_unitRate_nonneg" CHECK ("unitRate" >= 0) NOT VALID;
ALTER TABLE "OilCompanyLedger" ADD CONSTRAINT "chk_OilCompanyLedger_amount_nonneg" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "PaymentReceipt" ADD CONSTRAINT "chk_PaymentReceipt_amount_nonneg" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "PersonalTransaction" ADD CONSTRAINT "chk_PersonalTransaction_amount_nonneg" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "PersonalUdhaari" ADD CONSTRAINT "chk_PersonalUdhaari_balanceAmount_nonneg" CHECK ("balanceAmount" >= 0) NOT VALID;
ALTER TABLE "PersonalUdhaari" ADD CONSTRAINT "chk_PersonalUdhaari_recoveredAmount_nonneg" CHECK ("recoveredAmount" >= 0) NOT VALID;
ALTER TABLE "PersonalUdhaari" ADD CONSTRAINT "chk_PersonalUdhaari_totalAmount_nonneg" CHECK ("totalAmount" >= 0) NOT VALID;
ALTER TABLE "Product" ADD CONSTRAINT "chk_Product_gstRate_nonneg" CHECK ("gstRate" >= 0) NOT VALID;
ALTER TABLE "Product" ADD CONSTRAINT "chk_Product_maxStock_nonneg" CHECK ("maxStock" >= 0) NOT VALID;
ALTER TABLE "Product" ADD CONSTRAINT "chk_Product_minStock_nonneg" CHECK ("minStock" >= 0) NOT VALID;
ALTER TABLE "Product" ADD CONSTRAINT "chk_Product_saleRate_nonneg" CHECK ("saleRate" >= 0) NOT VALID;
ALTER TABLE "Product" ADD CONSTRAINT "chk_Product_unitCost_nonneg" CHECK ("unitCost" >= 0) NOT VALID;
ALTER TABLE "ProductUpdateHistory" ADD CONSTRAINT "chk_ProductUpdateHistory_snapshotGstRate_nonneg" CHECK ("snapshotGstRate" >= 0) NOT VALID;
ALTER TABLE "ProductUpdateHistory" ADD CONSTRAINT "chk_ProductUpdateHistory_snapshotSaleRate_nonneg" CHECK ("snapshotSaleRate" >= 0) NOT VALID;
ALTER TABLE "ProductUpdateHistory" ADD CONSTRAINT "chk_ProductUpdateHistory_snapshotUnitCost_nonneg" CHECK ("snapshotUnitCost" >= 0) NOT VALID;
ALTER TABLE "SalaryAdvance" ADD CONSTRAINT "chk_SalaryAdvance_amount_nonneg" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "SalaryAdvance" ADD CONSTRAINT "chk_SalaryAdvance_balanceAmount_nonneg" CHECK ("balanceAmount" >= 0) NOT VALID;
ALTER TABLE "SalaryAdvance" ADD CONSTRAINT "chk_SalaryAdvance_recoveredAmount_nonneg" CHECK ("recoveredAmount" >= 0) NOT VALID;
ALTER TABLE "SalaryBonus" ADD CONSTRAINT "chk_SalaryBonus_amount_nonneg" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "SalaryBonus" ADD CONSTRAINT "chk_SalaryBonus_month_nonneg" CHECK ("month" >= 0) NOT VALID;
ALTER TABLE "SalaryBonus" ADD CONSTRAINT "chk_SalaryBonus_year_nonneg" CHECK ("year" >= 0) NOT VALID;
ALTER TABLE "SalaryDrawing" ADD CONSTRAINT "chk_SalaryDrawing_amount_nonneg" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "SalaryDrawing" ADD CONSTRAINT "chk_SalaryDrawing_month_nonneg" CHECK ("month" >= 0) NOT VALID;
ALTER TABLE "SalaryDrawing" ADD CONSTRAINT "chk_SalaryDrawing_year_nonneg" CHECK ("year" >= 0) NOT VALID;
ALTER TABLE "SalaryPaymentRequest" ADD CONSTRAINT "chk_SalaryPaymentRequest_amount_nonneg" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "SalaryPaymentRequest" ADD CONSTRAINT "chk_SalaryPaymentRequest_month_nonneg" CHECK ("month" >= 0) NOT VALID;
ALTER TABLE "SalaryPaymentRequest" ADD CONSTRAINT "chk_SalaryPaymentRequest_year_nonneg" CHECK ("year" >= 0) NOT VALID;
ALTER TABLE "StockRecord" ADD CONSTRAINT "chk_StockRecord_loadingIn_nonneg" CHECK ("loadingIn" >= 0) NOT VALID;
ALTER TABLE "StockRecord" ADD CONSTRAINT "chk_StockRecord_returned_nonneg" CHECK ("returned" >= 0) NOT VALID;
ALTER TABLE "StockRecord" ADD CONSTRAINT "chk_StockRecord_salesQty_nonneg" CHECK ("salesQty" >= 0) NOT VALID;
ALTER TABLE "UdhaariRecovery" ADD CONSTRAINT "chk_UdhaariRecovery_amount_nonneg" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "User" ADD CONSTRAINT "chk_User_failedLoginAttempts_nonneg" CHECK ("failedLoginAttempts" >= 0) NOT VALID;
ALTER TABLE "VehicleAgencyAsset" ADD CONSTRAINT "chk_VehicleAgencyAsset_price_nonneg" CHECK ("price" >= 0) NOT VALID;
ALTER TABLE "VehicleTripLog" ADD CONSTRAINT "chk_VehicleTripLog_cylindersDelivered_nonneg" CHECK ("cylindersDelivered" >= 0) NOT VALID;
ALTER TABLE "VehicleTripLog" ADD CONSTRAINT "chk_VehicleTripLog_cylindersLoaded_nonneg" CHECK ("cylindersLoaded" >= 0) NOT VALID;
ALTER TABLE "VehicleTripLog" ADD CONSTRAINT "chk_VehicleTripLog_cylindersReturned_nonneg" CHECK ("cylindersReturned" >= 0) NOT VALID;
ALTER TABLE "VehicleTripLog" ADD CONSTRAINT "chk_VehicleTripLog_departureAccuracy_nonneg" CHECK ("departureAccuracy" >= 0) NOT VALID;
ALTER TABLE "VehicleTripLog" ADD CONSTRAINT "chk_VehicleTripLog_departureLat_range" CHECK ("departureLat" BETWEEN -90 AND 90) NOT VALID;
ALTER TABLE "VehicleTripLog" ADD CONSTRAINT "chk_VehicleTripLog_departureLng_range" CHECK ("departureLng" BETWEEN -180 AND 180) NOT VALID;
ALTER TABLE "VehicleTripLog" ADD CONSTRAINT "chk_VehicleTripLog_returnAccuracy_nonneg" CHECK ("returnAccuracy" >= 0) NOT VALID;
ALTER TABLE "VehicleTripLog" ADD CONSTRAINT "chk_VehicleTripLog_returnLat_range" CHECK ("returnLat" BETWEEN -90 AND 90) NOT VALID;
ALTER TABLE "VehicleTripLog" ADD CONSTRAINT "chk_VehicleTripLog_returnLng_range" CHECK ("returnLng" BETWEEN -180 AND 180) NOT VALID;
ALTER TABLE "VehicleTripLog" ADD CONSTRAINT "chk_VehicleTripLog_tripNumber_nonneg" CHECK ("tripNumber" >= 0) NOT VALID;
ALTER TABLE "VendorLedger" ADD CONSTRAINT "chk_VendorLedger_creditLimit_nonneg" CHECK ("creditLimit" >= 0) NOT VALID;
ALTER TABLE "VendorLedgerEntry" ADD CONSTRAINT "chk_VendorLedgerEntry_amount_nonneg" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "WorkShift" ADD CONSTRAINT "chk_WorkShift_gracePeriod_nonneg" CHECK ("gracePeriod" >= 0) NOT VALID;
ALTER TABLE "CommercialSale" ADD CONSTRAINT "chk_CommercialSale_qty_pos" CHECK ("qty" > 0) NOT VALID;
ALTER TABLE "CommercialSale" ADD CONSTRAINT "chk_CommercialSale_amount_calc" CHECK (abs("amount" - "qty" * "rate") < 0.01) NOT VALID;
ALTER TABLE "OfficeTransaction" ADD CONSTRAINT "chk_OfficeTransaction_qty_pos" CHECK ("qty" > 0) NOT VALID;
ALTER TABLE "PaymentReceipt" ADD CONSTRAINT "chk_PaymentReceipt_amount_pos" CHECK ("amount" > 0) NOT VALID;
ALTER TABLE "CompanyPayment" ADD CONSTRAINT "chk_CompanyPayment_amount_pos" CHECK ("amount" > 0) NOT VALID;
ALTER TABLE "Expense" ADD CONSTRAINT "chk_Expense_amount_pos" CHECK ("amount" > 0) NOT VALID;
ALTER TABLE "EmployeeExpense" ADD CONSTRAINT "chk_EmployeeExpense_amount_pos" CHECK ("amount" > 0) NOT VALID;
ALTER TABLE "Product" ADD CONSTRAINT "chk_Product_gstRate_pct" CHECK ("gstRate" <= 100) NOT VALID;
ALTER TABLE "ProductUpdateHistory" ADD CONSTRAINT "chk_ProductUpdateHistory_snapshotGstRate_pct" CHECK ("snapshotGstRate" <= 100) NOT VALID;
ALTER TABLE "FdLoanRecord" ADD CONSTRAINT "chk_FdLoanRecord_interestRate_pct" CHECK ("interestRate" <= 100) NOT VALID;
ALTER TABLE "FdLoanRecord" ADD CONSTRAINT "chk_FdLoanRecord_emiDay_range" CHECK ("emiDay" BETWEEN 1 AND 31) NOT VALID;
ALTER TABLE "SalaryBonus" ADD CONSTRAINT "chk_SalaryBonus_month_range" CHECK ("month" BETWEEN 1 AND 12) NOT VALID;
ALTER TABLE "SalaryDrawing" ADD CONSTRAINT "chk_SalaryDrawing_month_range" CHECK ("month" BETWEEN 1 AND 12) NOT VALID;
ALTER TABLE "SalaryPaymentRequest" ADD CONSTRAINT "chk_SalaryPaymentRequest_month_range" CHECK ("month" BETWEEN 1 AND 12) NOT VALID;
ALTER TABLE "DeliveryTarget" ADD CONSTRAINT "chk_DeliveryTarget_month_range" CHECK ("month" BETWEEN 1 AND 12) NOT VALID;
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "chk_LeaveRequest_dates_ordered" CHECK ("endDate" >= "startDate") NOT VALID;
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "chk_LeaveRequest_totalDays_pos" CHECK ("totalDays" > 0) NOT VALID;
ALTER TABLE "SalaryAdvance" ADD CONSTRAINT "chk_SalaryAdvance_recovered_le_amount" CHECK ("recoveredAmount" <= "amount" + 0.01) NOT VALID;
ALTER TABLE "PersonalUdhaari" ADD CONSTRAINT "chk_PersonalUdhaari_recovered_le_total" CHECK ("recoveredAmount" <= "totalAmount" + 0.01) NOT VALID;

DO $$
DECLARE
  r record;
  failed text[] := '{}';
BEGIN
  FOR r IN
    SELECT conrelid::regclass::text AS tbl, conname
    FROM pg_constraint
    WHERE contype = 'c' AND NOT convalidated AND conname LIKE 'chk_%'
      AND connamespace = current_schema()::regnamespace
  LOOP
    BEGIN
      EXECUTE format('ALTER TABLE %s VALIDATE CONSTRAINT %I', r.tbl, r.conname);
    EXCEPTION WHEN check_violation THEN
      failed := failed || (r.tbl || '.' || r.conname);
    END;
  END LOOP;
  IF array_length(failed, 1) > 0 THEN
    RAISE WARNING 'Existing rows violate % constraint(s); they stay NOT VALID (still enforced for new writes): %. Run "npm run db:integrity".',
      array_length(failed, 1), array_to_string(failed, ', ');
  END IF;
END $$;
