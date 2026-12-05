# Permission Matrix — Server Actions

Generated from `src/lib/rbac.ts` (`DEFAULT_PERMISSIONS`) and `src/app/actions/*.ts` (`docs/SECURITY_HARDENING_PLAN.md`, Phase 1 item 2).

Total exported server actions: **295**

| Action | Resource : Action | Tab Guard | Default Allowed Roles |
|---|---|---|---|
| `agency-settings.updateAgencyBranding` | `branding:update` | — | ADMIN |
| `analytics.getRevenueTrend` | `analytics:read` | — | ADMIN, MANAGER |
| `analytics.getProductSales` | `analytics:read` | — | ADMIN, MANAGER |
| `analytics.getDeliveryBoyPerformance` | `analytics:read` | — | ADMIN, MANAGER |
| `analytics.getTopCustomers` | `analytics:read` | — | ADMIN, MANAGER |
| `analytics.getPLSummary` | `analytics:read` | — | ADMIN, MANAGER |
| `analytics.getInventoryTurnover` | `analytics:read` | — | ADMIN, MANAGER |
| `api-gateway.generateApiKey` | `apiKeys:create` | — | ADMIN |
| `api-gateway.getApiKeys` | `apiKeys:read` | — | ADMIN |
| `api-gateway.revokeApiKey` | `apiKeys:update` | — | ADMIN |
| `api-gateway.createWebhook` | `apiKeys:create` | — | ADMIN |
| `api-gateway.getWebhooks` | `apiKeys:read` | — | ADMIN |
| `api-gateway.deleteWebhook` | `apiKeys:delete` | — | ADMIN |
| `approvals.submitDailySummary` | `approvals:create` | — | ADMIN, MANAGER |
| `approvals.approveOrRejectSummary` | `approvals:update` | — | ADMIN, MANAGER |
| `assets.getFinancialSummary` | `assets:read` | — | ADMIN, MANAGER |
| `assets.getRevenueAndCOGSBreakdown` | `assets:read` | — | ADMIN, MANAGER |
| `assets.getExpenseBreakdown` | `assets:read` | — | ADMIN, MANAGER |
| `assets.getPhysicalAssets` | `assets:read` | — | ADMIN, MANAGER |
| `assets.getInventoryValuation` | `assets:read` | — | ADMIN, MANAGER |
| `assets.getPayrollSummary` | `assets:read` | — | ADMIN, MANAGER |
| `assets.getTopDebtors` | `assets:read` | — | ADMIN, MANAGER |
| `assets.updateAsset` | `assets:update` | — | ADMIN |
| `assets.getCompanyPaymentSummary` | `assets:read` | — | ADMIN, MANAGER |
| `assets.generateAssetsReport` | `assets:read` | — | ADMIN, MANAGER |
| `assets.getAssetsExcelSpec` | `assets:read` | — | ADMIN, MANAGER |
| `assets.generateAssetsExcelReport` | `assets:read` (delegates to `generateAssetsReport`) | — | ADMIN, MANAGER |
| `attendance.punchIn` | `attendance:create` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF, DELIVERY_BOY |
| `attendance.punchOut` | `attendance:create` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF, DELIVERY_BOY |
| `attendance.getMyTodayAttendance` | `attendance:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF, DELIVERY_BOY |
| `attendance.getMyAttendanceHistory` | `attendance:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF, DELIVERY_BOY |
| `attendance.getAttendanceSummary` | `attendance:read` | — | ADMIN, MANAGER |
| `attendance.markAttendance` | `attendance:update` | — | ADMIN, MANAGER |
| `attendance.bulkMarkAttendance` | `attendance:create` | — | ADMIN, MANAGER |
| `attendance.getTodayAttendanceSummary` | `attendance:read` | — | ADMIN, MANAGER |
| `attendance.submitRegularizationRequest` | `attendance:create` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF, DELIVERY_BOY |
| `attendance.getRegularizationRequests` | `attendance:read` | — | ADMIN, MANAGER |
| `attendance.reviewRegularizationRequest` | `attendance:update` | — | ADMIN, MANAGER |
| `attendance.createShift` | `attendance:create` | — | ADMIN, MANAGER |
| `attendance.getShifts` | `attendance:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF, DELIVERY_BOY |
| `attendance.deleteShift` | `attendance:delete` | — | ADMIN |
| `attendance.getAdminDashboardAttendanceSnapshot` | `attendance:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF, DELIVERY_BOY |
| `attendance.getAttendanceStreaks` | `attendance:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF, DELIVERY_BOY |
| `attendance.getLateEarlyReport` | `attendance:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF, DELIVERY_BOY |
| `attendance.getOvertimeReport` | `attendance:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF, DELIVERY_BOY |
| `auth.loginAction` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `auth.loginWithPinAction` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `auth.verify2FALogin` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `auth.cancel2FALoginAction` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `auth.logoutAction` | Session (self-service) | — | Any authenticated user |
| `branches.getBranches` | `branches:read` | — | ADMIN, MANAGER |
| `branches.createBranch` | `branches:create` | — | ADMIN |
| `branches.updateBranch` | `branches:update` | — | ADMIN |
| `branches.deactivateBranch` | `branches:update` | — | ADMIN |
| `branches.transferBranchStock` | `branches:update` | — | ADMIN |
| `branches.getBranchManagers` | `branches:read` | — | ADMIN, MANAGER |
| `cashfree.createCashfreeOrder` | Role gate | — | ADMIN |
| `cashfree.verifyCashfreePayment` | Role gate | — | ADMIN |
| `cashfree.getBillingHistory` | Session (self-service) | — | Any authenticated user |
| `cashier-verification.getCashierVerificationDashboard` | `cashierVerification:read` | — | ADMIN, MANAGER, CASHIER |
| `cashier-verification.submitOrUpdateCashierVerification` | `cashierVerification:create` | — | ADMIN |
| `cashier-verification.reviewCashierVerificationReport` | `cashierVerification:update` | — | ADMIN |
| `cashier-verification.getCashierVerificationReportsList` | `cashierVerification:read` | — | ADMIN, MANAGER, CASHIER |
| `commercial-sales.createCommercialSale` | `commercialSales:create` | — | ADMIN, MANAGER, CASHIER, STAFF |
| `commercial-sales.deleteCommercialSale` | `commercialSales:delete` | — | ADMIN, MANAGER |
| `company-payments.getCompanyPayments` | `companyPayments:read` | — | ADMIN, MANAGER |
| `company-payments.createCompanyPayment` | `companyPayments:create` | — | ADMIN, MANAGER |
| `company-payments.updateCompanyPayment` | `companyPayments:update` | — | ADMIN, MANAGER |
| `company-payments.deleteCompanyPayment` | `companyPayments:delete` | — | ADMIN |
| `credit-ledger.createCreditEntry` | `creditLedger:create` | — | ADMIN, MANAGER, CASHIER, STAFF |
| `credit-ledger.addCustomer` | `creditLedger:create` | — | ADMIN, MANAGER |
| `credit-ledger.updateCreditEntry` | `creditLedger:update` | — | ADMIN, MANAGER |
| `customer-portal.getCustomerPortalData` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `customer-portal.raiseComplaintFromPortal` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `customers.createCustomer` | `customers:create` | — | ADMIN, MANAGER, CASHIER, STAFF |
| `customers.updateCustomer` | `customers:update` | — | ADMIN, MANAGER, CASHIER, STAFF |
| `customers.toggleCustomerStatus` | `customers:update` | — | ADMIN, MANAGER, CASHIER, STAFF |
| `customers.deleteCustomer` | `customers:delete` | — | ADMIN |
| `customers.deleteSelectedCustomers` | `customers:delete` | — | ADMIN |
| `customers.deleteAllCustomers` | `customers:delete` | — | ADMIN |
| `customers.recoverCustomer` | `customers:update` | — | ADMIN, MANAGER, CASHIER, STAFF |
| `customers.recoverSelectedCustomers` | `customers:update` | — | ADMIN, MANAGER, CASHIER, STAFF |
| `customers.getCustomerLinkedHistory` | `customers:read` | — | ADMIN, MANAGER, CASHIER, STAFF |
| `customers.unlinkCustomerRecord` | `customers:update` | — | ADMIN, MANAGER |
| `customers.unlinkAllCustomerRecords` | `customers:update` | — | ADMIN, MANAGER |
| `customers.permanentDeleteCustomer` | `customers:update` | — | ADMIN |
| `customers.permanentDeleteSelectedCustomers` | `customers:update` | — | ADMIN |
| `customers.getCustomersPaginated` | `customers:read` | — | ADMIN, MANAGER, STAFF |
| `cylinder-closing.getDeliveryBoyCylinderClosingForDate` | `cylinderClosings:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, DELIVERY_BOY |
| `cylinder-closing.submitDeliveryBoyCylinderClosing` | `cylinderClosings:create` | — | ADMIN, MANAGER, GODOWN_KEEPER, DELIVERY_BOY |
| `cylinder-closing.getCylinderClosingsOverview` | `cylinderClosings:read` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `cylinder-closing.godownVerifyCylinderClosing` | `cylinderClosings:update` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `cylinder-closing.confirmCylinderClosing` | `cylinderClosings:update` | — | ADMIN, MANAGER |
| `cylinder-closing.editCylinderClosing` | `cylinderClosings:update` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `cylinder-closing.createStaffCylinderClosing` | `cylinderClosings:create` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `cylinder-closing.getPendingReturnClosingsForGodown` | `godown:read` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `daily-closing.getDeliveryBoysForDate` | `dailyClosings:read` | — | ADMIN, MANAGER |
| `daily-closing.getOfficeStaffForDate` | `dailyClosings:read` | — | ADMIN, MANAGER |
| `daily-closing.createDailyClosingWithEmployees` | `dailyClosings:create` | — | ADMIN, MANAGER |
| `daily-closing.updateDailyClosingEmployee` | `dailyClosings:update` | — | ADMIN, MANAGER |
| `daily-closing.verifyCash` | `dailyClosings:update` | — | ADMIN, MANAGER |
| `daily-closing.getDailyClosingDetails` | `dailyClosings:read` | — | ADMIN, MANAGER, CASHIER, DELIVERY_BOY |
| `daily-closing.approveDailyClosing` | `dailyClosings:update` | — | ADMIN, MANAGER |
| `daily-closing.getDeliveryBoyClosingForDate` | `dailyClosings:read` | — | ADMIN, MANAGER, CASHIER, DELIVERY_BOY |
| `daily-closing.submitDeliveryBoyClosing` | `dailyClosings:create` | — | ADMIN, MANAGER, CASHIER, DELIVERY_BOY |
| `daily-closing.managerVerifyEmployeeClosing` | `dailyClosings:update` | — | ADMIN, MANAGER |
| `daily-closing.createDailyClosing` | `dailyClosings:create` | — | ADMIN, MANAGER |
| `daily-sheet.getDailySheetData` | `dailySheet:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF |
| `daily-sheet.saveDailySheet` | `dailySheet:create` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `daily-stock-register.getDailyStockRegisterData` | `stock:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF |
| `daily-stock-register.saveDailyStockAudit` | `stock:create` | — | ADMIN, MANAGER, GODOWN_KEEPER, STAFF |
| `daily-stock-register.updateAgencyStockLimits` | `stock:update` | — | ADMIN, MANAGER |
| `deliveries.createDeliveryRecord` | `deliveries:update` | — | ADMIN, MANAGER, GODOWN_KEEPER, DELIVERY_BOY |
| `deliveries.createMultipleDeliveryRecords` | `deliveries:update` | — | ADMIN, MANAGER, GODOWN_KEEPER, DELIVERY_BOY |
| `deliveries.collectPendingEmptyCylinder` | `deliveries:update` | — | ADMIN, MANAGER, GODOWN_KEEPER, DELIVERY_BOY |
| `delivery-count-requests.submitDeliveryCountRequest` | `deliveryCount:create` | — | ADMIN, DELIVERY_BOY |
| `delivery-count-requests.cancelDeliveryCountRequest` | `deliveryCount:create` | — | ADMIN, DELIVERY_BOY |
| `delivery-count-requests.reviewDeliveryCountRequest` | `deliveryCount:update` | — | ADMIN |
| `delivery-count-requests.bulkReviewDeliveryCountRequests` | `deliveryCount:update` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `delivery-count-requests.fulfillDeliveryCountRequest` | `deliveryCount:update` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `delivery-vehicles.createDeliveryVehicle` | `vehicles:create` | — | ADMIN, MANAGER |
| `delivery-vehicles.updateDeliveryVehicle` | `vehicles:update` | — | ADMIN, MANAGER |
| `delivery-vehicles.deleteDeliveryVehicle` | `vehicles:delete` | — | ADMIN |
| `delivery-vehicles.createVehicleTripLog` | `vehicles:create` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `delivery-vehicles.updateTripStatus` | `vehicles:update` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `delivery-vehicles.createVehicleReturnFromClosing` | `vehicles:create` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `delivery-vehicles.updateTripLog` | `vehicles:update` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `delivery-vehicles.softDeleteTripLog` | `vehicles:update` | — | ADMIN, MANAGER |
| `delivery-vehicles.restoreTripLog` | `vehicles:update` | — | ADMIN, MANAGER |
| `delivery-vehicles.permanentDeleteTripLog` | `vehicles:update` | — | ADMIN |
| `demo.submitDemoRequest` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `demo.updateDemoStatus` | Role gate | — | SYSTEM_ADMIN |
| `demo.addDemoNote` | Role gate | — | SYSTEM_ADMIN |
| `documents.uploadDocument` | `documents:create` | — | ADMIN, MANAGER |
| `documents.getDocuments` | `documents:read` | — | ADMIN, MANAGER |
| `documents.getDocumentForDownload` | `documents:read` | — | ADMIN, MANAGER |
| `documents.deleteDocument` | `documents:delete` | — | ADMIN |
| `documents.getExpiringDocuments` | `documents:read` | — | ADMIN, MANAGER |
| `documents.getEmployeeDocuments` | `documents:read` | — | ADMIN, MANAGER |
| `excel-export.getAgencyExportHeaderAction` | Session (self-service) | — | Any authenticated user |
| `excel-export.generateExcelWorkbookAction` | Session (self-service) | — | Any authenticated user |
| `expense-categories.getExpenseCategories` | `expenseCategories:read` | — | ADMIN, MANAGER |
| `expense-categories.createExpenseCategory` | `expenseCategories:create` | — | ADMIN |
| `expense-categories.updateExpenseCategory` | `expenseCategories:update` | — | ADMIN |
| `expense-categories.deleteExpenseCategory` | `expenseCategories:delete` | — | ADMIN |
| `expense-categories.getBudgetVsActual` | `expenseCategories:read` | — | ADMIN, MANAGER |
| `expense-categories.seedDefaultCategories` | `expenseCategories:update` | — | ADMIN |
| `expenses.createExpense` | `expenses:create` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER |
| `expenses.createAsset` | `expenses:create` | — | ADMIN |
| `expenses.deleteAsset` | `expenses:delete` | — | ADMIN |
| `expenses.submitEmployeeExpense` | `myExpenses:create` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF, DELIVERY_BOY |
| `expenses.getMyEmployeeExpenses` | `myExpenses:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF, DELIVERY_BOY |
| `expenses.getAgencyEmployeeExpensesForManager` | `expenses:read` | — | ADMIN, MANAGER |
| `expenses.getAgencyEmployeeExpensesForAdmin` | `expenses:read` | — | ADMIN |
| `expenses.managerReviewEmployeeExpense` | `expenses:update` | — | ADMIN |
| `expenses.adminReviewEmployeeExpense` | `expenses:update` | — | ADMIN |
| `expenses.deleteEmployeeExpense` | `myExpenses:create` | — | ADMIN |
| `export.getExportExcelSpec` | `export:read` | — | ADMIN, MANAGER |
| `export.exportToExcel` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `export.importCustomersFromExcel` | `export:create` | — | ADMIN |
| `export.exportToPDF` | `export:read` | — | ADMIN, MANAGER |
| `export.importOpeningStockFromExcel` | `export:create` | — | ADMIN |
| `godown-day-end.getGodownDayEndContext` | `godownDayEnd:read` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `godown-day-end.submitGodownDayEndReport` | `godownDayEnd:create` | `godown:day-end` | ADMIN, MANAGER, GODOWN_KEEPER |
| `godown-day-end.reviewGodownDayEndReport` | `godownDayEnd:update` | `godown:day-end` | ADMIN |
| `godown-day-end.getGodownDayEndReports` | `godownDayEnd:read` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `godown-inventory.receiveGodownStock` | `godown:update` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `godown-inventory.dispatchToOffice` | `godown:update` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `godown-inventory.getGodownInventoryMovements` | `godown:read` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `godown-inventory.getGodownStockLevels` | `godown:read` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `godown-inventory.updateGodownMovement` | `godown:update` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `godown-inventory.deleteGodownMovement` | `godown:delete` | — | ADMIN, GODOWN_KEEPER |
| `godown.createGodownEntry` | `godown:create` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `godown.recordGodownExit` | `godown:create` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `godown.approveGodownRecord` | `godown:update` | — | ADMIN, MANAGER |
| `godown.rejectGodownRecord` | `godown:update` | — | ADMIN, MANAGER |
| `godown.updateGodownEntry` | `godown:update` | — | ADMIN, MANAGER |
| `godown.createGodownRecord` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `godown.addCylinderType` | `godown:create` | — | ADMIN, MANAGER, GODOWN_KEEPER |
| `godown.softDeleteGodownRecord` | `godown:update` | — | ADMIN, MANAGER |
| `godown.restoreGodownRecord` | `godown:update` | — | ADMIN, MANAGER |
| `godown.permanentDeleteGodownRecord` | `godown:update` | — | ADMIN |
| `gst-invoicing.createGstInvoice` | `gstInvoices:create` | — | ADMIN, MANAGER, CASHIER, STAFF |
| `gst-invoicing.getProductStockMap` | `gstInvoices:read` | — | ADMIN, MANAGER, CASHIER, STAFF |
| `leave.applyForLeave` | `leaves:create` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF, DELIVERY_BOY |
| `leave.cancelLeave` | `leaves:create` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF, DELIVERY_BOY |
| `leave.reviewLeave` | `leaves:update` | — | ADMIN, MANAGER |
| `leave.bulkReviewLeaves` | `leaves:update` | — | ADMIN, MANAGER |
| `locale.setLocaleCookie` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `locale.setGoogleTranslateCookie` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `messaging.sendWhatsApp` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `messaging.sendSalarySlipWhatsApp` | `customers:create` | — | ADMIN |
| `messaging.sendDeliveryConfirmation` | `customers:create` | — | ADMIN, MANAGER, CASHIER, STAFF |
| `messaging.sendLowStockAlert` | `customers:create` | — | ADMIN, MANAGER, CASHIER, STAFF |
| `messaging.getMessageLogs` | `customers:read` | — | ADMIN |
| `monthly-records.getMonthlyMasterSheet` | `monthlyRecords:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF |
| `monthly-records.saveMonthlyMasterSheet` | `monthlyRecords:create` | — | ADMIN, MANAGER |
| `monthly-records.getMonthlyDaySheet` | `monthlyRecords:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF |
| `notifications.getMyNotifications` | Session (self-service) | — | Any authenticated user |
| `notifications.markNotificationRead` | Session (self-service) | — | Any authenticated user |
| `notifications.markAllNotificationsRead` | Session (self-service) | — | Any authenticated user |
| `office-transactions.verifyRegulatorNumber` | `transactions:read` | — | ADMIN, MANAGER, CASHIER, STAFF |
| `office-transactions.createOfficeTransaction` | `transactions:create` | — | ADMIN, MANAGER, CASHIER, STAFF |
| `office-transactions.deleteOfficeTransaction` | `transactions:delete` | — | ADMIN, MANAGER |
| `payment-receipts.createPaymentReceipt` | `paymentReceipts:create` | — | ADMIN, MANAGER, CASHIER, STAFF |
| `payment-receipts.getPaymentReceipts` | `paymentReceipts:read` | — | ADMIN, MANAGER, CASHIER, STAFF |
| `payment-receipts.getDailyCashReconciliation` | `paymentReceipts:read` | — | ADMIN, MANAGER |
| `payment-receipts.deletePaymentReceipt` | `paymentReceipts:delete` | — | ADMIN |
| `personal-accounts.createPersonalAccount` | `personalAccounts:create` | — | ADMIN |
| `personal-accounts.updatePersonalAccount` | `personalAccounts:update` | — | ADMIN |
| `personal-accounts.deletePersonalAccount` | `personalAccounts:delete` | — | ADMIN |
| `personal-accounts.getPersonalAccounts` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `personal-accounts.getPersonalAccountById` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `personal-transactions.addTransaction` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `personal-transactions.addTransfer` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `personal-transactions.editTransaction` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `personal-transactions.deleteTransaction` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `personal-transactions.getTransactions` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `personal-transactions.getAccountStatement` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `personal-transactions.linkToAgencyOperation` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `product-stock-history.getProductStockMovementHistory` | `inventory:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF |
| `products.createProduct` | `inventory:create` | — | ADMIN |
| `products.updateProduct` | `inventory:update` | — | ADMIN |
| `products.deleteProducts` | `inventory:delete` | — | ADMIN |
| `products.recoverProduct` | `inventory:update` | — | ADMIN |
| `products.getProductUpdateHistory` | `inventory:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF |
| `products.getProductLinkedHistory` | `inventory:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF |
| `products.unlinkProductRecord` | `inventory:update` | — | ADMIN, MANAGER |
| `products.unlinkAllProductRecords` | `inventory:update` | — | ADMIN, MANAGER |
| `products.permanentDeleteProduct` | `inventory:update` | — | ADMIN |
| `products.updateProductsSortOrder` | `inventory:update` | — | ADMIN, MANAGER |
| `products.setInitialStartingStock` | `inventory:update` | — | ADMIN, MANAGER |
| `profile.getUserProfileData` | Session (self-service) | — | Any authenticated user |
| `profile.updateUserProfile` | Session (self-service) | — | Any authenticated user |
| `profile.uploadProfileAvatarAction` | Session (self-service) | — | Any authenticated user |
| `profile.removeProfileAvatarAction` | Session (self-service) | — | Any authenticated user |
| `rbac.getRolePermissions` | `accessManagement:read` | `security:rbac` | ADMIN |
| `rbac.savePermissionsBatch` | `accessManagement:create` | `security:rbac` | ADMIN |
| `rbac.clearUserPermissionOverrides` | `accessManagement:update` | `security:rbac` | ADMIN |
| `regulators.getRegulatorRecords` | `regulators:read` | — | ADMIN, MANAGER, CASHIER, STAFF |
| `salaries.setSalaryProfile` | `salaries:update` | `salaries:Salary Profiles` | ADMIN, MANAGER |
| `salaries.getSalaryProfiles` | `salaries:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF, DELIVERY_BOY |
| `salaries.createSalaryDrawing` | `salaries:create` | — | ADMIN, MANAGER |
| `salaries.getSalaryDrawings` | `salaries:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF, DELIVERY_BOY |
| `salaries.deleteSalaryDrawing` | `salaries:delete` | — | ADMIN, MANAGER |
| `salaries.createAdvance` | `salaries:create` | `salaries:Advances / Udhari` | ADMIN, MANAGER |
| `salaries.getAdvances` | `salaries:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF, DELIVERY_BOY |
| `salaries.recoverAdvance` | `salaries:update` | `salaries:Advances / Udhari` | ADMIN, MANAGER |
| `salaries.deleteAdvance` | `salaries:delete` | `salaries:Advances / Udhari` | ADMIN |
| `salaries.createBonus` | `salaries:create` | `salaries:Bonuses` | ADMIN, MANAGER |
| `salaries.getBonuses` | `salaries:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF, DELIVERY_BOY |
| `salaries.deleteBonus` | `salaries:delete` | `salaries:Bonuses` | ADMIN |
| `salaries.getPayrollSummary` | `salaries:read` | — | ADMIN, MANAGER, GODOWN_KEEPER, CASHIER, STAFF, DELIVERY_BOY |
| `salary-requests.createSalaryRequest` | `salaries:create` | — | ADMIN, MANAGER |
| `salary-requests.managerApproveSalaryRequest` | `salaries:update` | — | ADMIN, MANAGER |
| `salary-requests.managerRejectSalaryRequest` | `salaries:update` | — | ADMIN, MANAGER |
| `salary-requests.approveSalaryRequest` | `salaries:update` | — | ADMIN |
| `salary-requests.rejectSalaryRequest` | `salaries:update` | — | ADMIN |
| `salary-requests.getSalaryRequests` | `salaries:read` | — | ADMIN, MANAGER |
| `security-requests.requestSecurityChange` | Session (self-service) | — | Any authenticated user |
| `security-requests.cancelSecurityChangeRequest` | Session (self-service) | — | Any authenticated user |
| `security-requests.updateCredentialWithMFA` | Session (self-service) | — | Any authenticated user |
| `security-requests.updateCredentialWithApprovalToken` | Session (self-service) | — | Any authenticated user |
| `security-requests.adminGetSecurityRequests` | Role gate | — | ADMIN |
| `security-requests.adminApproveSecurityRequest` | Role gate | — | ADMIN |
| `security-requests.adminRejectSecurityRequest` | Role gate | — | ADMIN |
| `signup.signupAgencyAction` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `staff.createStaffUser` | `staff:create` | — | ADMIN |
| `staff.updateStaffUser` | `staff:update` | — | ADMIN |
| `staff.deleteStaffUser` | `staff:delete` | — | ADMIN |
| `staff.toggleStaffStatus` | `staff:update` | — | ADMIN |
| `staff.getCustomRoles` | `staff:read` | — | ADMIN, MANAGER |
| `staff.createCustomRole` | `staff:create` | — | ADMIN |
| `staff.deleteCustomRole` | `staff:delete` | — | ADMIN |
| `subscription.getCurrentSubscription` | Session (self-service) | — | Any authenticated user |
| `subscription.getAllSubscriptions` | Role gate | — | SYSTEM_ADMIN |
| `subscription.assignPlan` | Role gate | — | SYSTEM_ADMIN |
| `subscription.startTrial` | Role gate | — | SYSTEM_ADMIN |
| `subscription.checkSubscriptionStatus` | Role gate | — | SYSTEM_ADMIN |
| `subscription.getBillingStats` | Role gate | — | SYSTEM_ADMIN |
| `system-admin.createAgency` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `system-admin.updateAgencyFeatures` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `system-admin.updateAgencyStatus` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `system-admin.updateAgency` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `system-admin.addAgencyUser` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `system-admin.toggleAgencyUser` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `system-admin.getPlatformStats` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `system-admin.impersonateAgency` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `tax-summary.getTaxSummary` | Public / unauthenticated | — | Public (rate-limited + validated) |
| `twofa.initiate2FASetup` | Session (self-service) | — | Any authenticated user |
| `twofa.confirm2FASetup` | Session (self-service) | — | Any authenticated user |
| `twofa.disable2FA` | Session (self-service) | — | Any authenticated user |
| `twofa.get2FAStatus` | Session (self-service) | — | Any authenticated user |
| `twofa.setUserLoginPin` | Session (self-service) | — | Any authenticated user |
| `twofa.adminResetUser2FA` | Role gate | — | SYSTEM_ADMIN |
