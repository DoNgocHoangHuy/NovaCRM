export type Paged<T> = { items: T[]; page: number; pageSize: number; totalCount: number; totalPages: number }

export type RoleName = 'Admin' | 'Manager' | 'Sales'
export type CustomerType = 'Individual' | 'Company'
export type CustomerStatus = 'Lead' | 'Prospect' | 'Customer' | 'Churned'
export type LeadSource = 'Website' | 'Referral' | 'SocialMedia' | 'Event' | 'ColdCall' | 'Advertising' | 'Other'
export type OpportunityStage = 'Prospecting' | 'Qualification' | 'Proposal' | 'Negotiation' | 'Won' | 'Lost'
export type QuoteStatus = 'Draft' | 'PendingApproval' | 'Sent' | 'Accepted' | 'Rejected' | 'Expired'
export type QuoteApprovalStatus = 'None' | 'Pending' | 'Approved' | 'Rejected'
export type ContractStatus = 'Draft' | 'PendingSignature' | 'Active' | 'Completed' | 'Terminated'
export type PaymentStatus = 'Pending' | 'Paid' | 'Overdue' | 'Cancelled'
export type ActivityType = 'Call' | 'Email' | 'Meeting' | 'Visit' | 'Task'
export type ActivityStatus = 'Planned' | 'Completed' | 'Cancelled'
export type Priority = 'Low' | 'Normal' | 'High' | 'Urgent'

export type BulkActionResult = { affected: number; skipped: number; errors: string[] }

export type UserInfo = {
  id: string; email: string; fullName: string; employeeId: string | null; roles: string[]
  avatarUrl?: string | null; twoFactorEnabled?: boolean
}
export type AuthResponse = {
  accessToken: string; accessTokenExpiresAt: string; refreshToken?: string | null; user: UserInfo
  requiresTwoFactor?: boolean; twoFactorChallengeToken?: string | null
}
export type TwoFactorSetupResponse = {
  sharedKey: string; formattedKey: string; otpauthUri: string; enabled: boolean
}
export type ForgotPasswordResponse = { message: string }

export type Contact = {
  id: string; fullName: string; position: string | null; email: string | null; phone: string | null; isPrimary: boolean
}
export type ContactRequest = {
  fullName: string; position?: string; email?: string; phone?: string; isPrimary: boolean
}

export type Customer = {
  id: string; code: string; name: string; type: CustomerType; email: string | null; phone: string | null
  industry: string | null; status: CustomerStatus; source: LeadSource
  ownerId: string | null; ownerName: string | null; createdAt: string
}
export type CustomerDetail = Customer & {
  website: string | null; taxCode: string | null; address: string | null; city: string | null
  notes: string | null; opportunityCount: number; totalWonRevenue: number; contacts: Contact[]
  rowVersion?: string | null
}
export type CustomerRequest = {
  name: string; type: CustomerType; email?: string; phone?: string; website?: string; taxCode?: string
  address?: string; city?: string; industry?: string; source: LeadSource; status: CustomerStatus
  notes?: string; ownerId?: string; rowVersion?: string | null
}

export type Employee = {
  id: string; code: string; fullName: string; email: string; phone: string | null
  department: string | null; position: string | null; isActive: boolean; userId: string | null; roles: string[]
  avatarUrl?: string | null; rowVersion?: string | null
}
export type UpdateEmployeeRequest = {
  fullName: string; phone?: string; department?: string; position?: string; isActive: boolean; role?: RoleName
  rowVersion?: string | null
}
export type RegisterRequest = {
  email: string; password: string; fullName: string; phone?: string; department?: string; position?: string; role: RoleName
}

export type Product = {
  id: string; code: string; name: string; description: string | null; unit: string; unitPrice: number; isActive: boolean
  rowVersion?: string | null
}
export type ProductRequest = {
  code: string; name: string; description?: string; unit: string; unitPrice: number; isActive: boolean
  rowVersion?: string | null
}

export type Opportunity = {
  id: string; code: string; title: string; customerId: string; customerName: string
  ownerId: string | null; ownerName: string | null; stage: OpportunityStage
  amount: number; probability: number; expectedCloseDate: string | null; actualCloseDate: string | null; createdAt: string
}
export type OpportunityDetail = Opportunity & {
  description: string | null; lostReason: string | null; rowVersion?: string | null
}
export type OpportunityRequest = {
  title: string; customerId: string; ownerId?: string | null; amount: number
  probability?: number | null; expectedCloseDate?: string | null; description?: string | null
  rowVersion?: string | null
}
export type PipelineStage = {
  stage: OpportunityStage; count: number; totalAmount: number; weightedAmount: number; items: Opportunity[]
}

export type Activity = {
  id: string; type: ActivityType; subject: string; description: string | null; dueDate: string
  status: ActivityStatus; priority: Priority; completedAt: string | null
  customerId: string | null; customerName: string | null; opportunityId: string | null
  assignedToId: string | null; assignedToName: string | null; isOverdue: boolean
  rowVersion?: string | null
}
export type ActivityRequest = {
  type: ActivityType; subject: string; description?: string | null; dueDate: string; priority: Priority
  customerId?: string | null; opportunityId?: string | null; assignedToId?: string | null
  rowVersion?: string | null
}

export type Quote = {
  id: string; code: string; customerId: string; customerName: string; opportunityId: string | null
  status: QuoteStatus; issueDate: string; validUntil: string; total: number; createdAt: string
  maxDiscountPercent?: number; requiresApproval?: boolean; approvalStatus?: QuoteApprovalStatus
}
export type QuoteItem = {
  id: string; productId: string | null; description: string; quantity: number
  unitPrice: number; discountPercent: number; lineTotal: number
}
export type QuoteDetail = Quote & {
  taxPercent: number; subTotal: number; taxAmount: number; notes: string | null; items: QuoteItem[]
  approvedByName?: string | null; approvedAt?: string | null; approvalNote?: string | null
  customerEmail?: string | null; rowVersion?: string | null
}
export type QuoteItemRequest = {
  productId?: string | null; description?: string | null; quantity: number; unitPrice?: number | null; discountPercent: number
}
export type QuoteRequest = {
  customerId: string; opportunityId?: string | null; issueDate?: string | null; validUntil: string
  taxPercent: number; notes?: string | null; items: QuoteItemRequest[]; rowVersion?: string | null
}

export type ContractPayment = {
  id: string; contractId: string; title: string; amount: number; dueDate: string
  paidDate: string | null; status: PaymentStatus; invoiceNumber: string | null
  paymentMethod: string | null; notes: string | null; isOverdue: boolean
}
export type ContractPaymentRequest = {
  title: string; amount: number; dueDate: string; invoiceNumber?: string | null; paymentMethod?: string | null; notes?: string | null
}

export type Contract = {
  id: string; code: string; title: string; customerId: string; customerName: string; status: ContractStatus
  value: number; startDate: string; endDate: string | null; signedDate: string | null
  paidAmount?: number; remainingAmount?: number
}
export type ContractDetail = Contract & {
  opportunityId: string | null; quoteId: string | null; paymentTerms: string | null; notes: string | null; createdAt: string
  overdueAmount?: number; payments?: ContractPayment[]; rowVersion?: string | null
}
export type ContractRequest = {
  customerId: string; opportunityId?: string | null; title: string; value: number
  startDate: string; endDate?: string | null; signedDate?: string | null
  paymentTerms?: string | null; notes?: string | null; rowVersion?: string | null
}
export type CreateContractFromQuoteRequest = {
  title?: string | null; startDate: string; endDate?: string | null; paymentTerms?: string | null
}

export type EmployeeKpi = {
  employeeId: string; employeeName: string; target: number; actual: number; achievementPercent: number
  wonDeals: number; openOpportunities: number; openPipelineValue: number
}
export type MonthlyKpi = {
  month: number; target: number; actual: number; achievementPercent: number
}

export type DashboardActivityItem = {
  id: string; type: ActivityType; subject: string; dueDate: string; customerName: string | null; isOverdue: boolean
}

export type Dashboard = {
  summary: {
    totalCustomers: number; newCustomersThisMonth: number; openOpportunities: number
    pipelineValue: number; weightedPipelineValue: number; revenueThisMonth: number; revenueLastMonth: number
    revenueGrowthPercent: number; winRatePercent: number; activeContracts: number
    pendingActivities: number; overdueActivities: number; targetThisMonth: number; targetAchievementPercent: number
  }
  revenueByMonth: { month: string; revenue: number; target: number }[]
  pipelineByStage: { stage: OpportunityStage; count: number; amount: number }[]
  topSalespeople: { employeeId: string; name: string; revenue: number; wonDeals: number }[]
  customersBySource: { source: LeadSource; count: number }[]
  customersByStatus: { status: CustomerStatus; count: number }[]
  upcomingActivities: DashboardActivityItem[]
  overdueActivities?: DashboardActivityItem[]
}

export type CustomerOppSummary = {
  id: string; code: string; title: string; stage: OpportunityStage; amount: number; probability: number; expectedCloseDate: string | null
}
export type CustomerQuoteSummary = {
  id: string; code: string; status: QuoteStatus; issueDate: string; validUntil: string; total: number
}
export type CustomerContractSummary = {
  id: string; code: string; title: string; status: ContractStatus; value: number; startDate: string; endDate: string | null
}
export type CustomerActivitySummary = {
  id: string; type: ActivityType; subject: string; dueDate: string; status: ActivityStatus; priority: Priority; isOverdue: boolean
}
export type TimelineEvent = {
  id: string; kind: string; title: string; subtitle: string | null; author: string | null
  badge: string | null; timestamp: string; link: string | null
}
export type CustomerOverview = {
  customer: CustomerDetail
  opportunities: CustomerOppSummary[]
  quotes: CustomerQuoteSummary[]
  contracts: CustomerContractSummary[]
  activities: CustomerActivitySummary[]
  timeline: TimelineEvent[]
}
export type TransferCustomersResult = {
  customersTransferred: number; opportunitiesTransferred: number; activitiesTransferred: number
}
export type ImportCustomersResult = {
  imported: number; skipped: number; errors: string[]
}

export type AuditLog = {
  id: string; userId: string | null; userName: string; action: string
  entityType: string; entityId: string | null; entityCode: string | null; summary: string
  oldValues?: string | null; newValues?: string | null; changedFields?: string | null; createdAt: string
}

export type AttachmentItem = {
  id: string; entityType: string; entityId: string; fileName: string; contentType: string
  sizeBytes: number; category: string; uploadedByName: string; createdAt: string; downloadUrl: string
}

export type EntityNoteItem = {
  id: string; entityType: string; entityId: string; content: string
  authorName: string; authorEmployeeId: string | null; mentionedEmployeeIds: string[]
  isPinned: boolean; createdAt: string
}

export type DeletedRecord = {
  id: string; entityType: string; code: string | null; title: string; subtitle: string | null; deletedAt: string
}

export type NotificationItem = {
  id: string; category: string; severity: 'danger' | 'warning' | 'info'; title: string; subtitle: string; link: string; date: string
}
export type NotificationSummary = { totalCount: number; urgentCount: number; items: NotificationItem[] }

export type SearchHit = {
  type: 'Customer' | 'Opportunity' | 'Quote' | 'Contract' | 'Product'
  id: string; code: string; title: string; subtitle: string | null; route: string
}

export type ReportOverview = {
  year: number
  totalRevenue: number; totalTarget: number; achievementPercent: number
  totalWonDeals: number; totalLostDeals: number; winRatePercent: number
  avgDealSize: number; activeContractsValue: number
  monthlyPerformance: { month: number; revenue: number; target: number; wonDeals: number; newCustomers: number }[]
  conversionFunnel: { stage: OpportunityStage; count: number; amount: number; sharePercent: number }[]
  byIndustry: { industry: string; customerCount: number; wonRevenue: number }[]
  byCity: { city: string; customerCount: number }[]
  topProducts: { productName: string; totalQuantity: number; totalRevenue: number }[]
  expiringContracts: { id: string; code: string; title: string; customerName: string; value: number; endDate: string; daysRemaining: number }[]
}
