import type {
  ActivityStatus, ActivityType, ContractStatus, CustomerStatus, CustomerType,
  LeadSource, OpportunityStage, PaymentStatus, Priority, QuoteApprovalStatus, QuoteStatus, RoleName,
} from './api/types'

export const roleLabel: Record<string, string> = {
  Admin: 'Quản trị viên', Manager: 'Quản lý', Sales: 'Nhân viên kinh doanh',
}
export const rolesList: RoleName[] = ['Admin', 'Manager', 'Sales']

export const customerStatusLabel: Record<CustomerStatus, string> = {
  Lead: 'Tiềm năng', Prospect: 'Đang chăm sóc', Customer: 'Khách hàng', Churned: 'Ngừng hợp tác',
}
export const customerTypeLabel: Record<CustomerType, string> = { Individual: 'Cá nhân', Company: 'Doanh nghiệp' }
export const sourceLabel: Record<LeadSource, string> = {
  Website: 'Website', Referral: 'Giới thiệu', SocialMedia: 'Mạng xã hội', Event: 'Sự kiện',
  ColdCall: 'Gọi điện', Advertising: 'Quảng cáo', Other: 'Khác',
}
export const stageLabel: Record<OpportunityStage, string> = {
  Prospecting: 'Tiếp cận', Qualification: 'Đánh giá', Proposal: 'Báo giá', Negotiation: 'Đàm phán', Won: 'Thắng', Lost: 'Thất bại',
}
export const quoteStatusLabel: Record<QuoteStatus, string> = {
  Draft: 'Nháp', PendingApproval: 'Chờ duyệt', Sent: 'Đã gửi', Accepted: 'Chấp nhận', Rejected: 'Từ chối', Expired: 'Hết hạn',
}
export const approvalStatusLabel: Record<QuoteApprovalStatus, string> = {
  None: 'Không cần duyệt', Pending: 'Chờ quản lý duyệt', Approved: 'Đã phê duyệt', Rejected: 'Bị từ chối duyệt',
}
export const contractStatusLabel: Record<ContractStatus, string> = {
  Draft: 'Nháp', PendingSignature: 'Chờ ký', Active: 'Hiệu lực', Completed: 'Hoàn thành', Terminated: 'Chấm dứt',
}
export const paymentStatusLabel: Record<PaymentStatus, string> = {
  Pending: 'Chưa thu', Paid: 'Đã thu', Overdue: 'Quá hạn', Cancelled: 'Đã huỷ',
}
export const activityTypeLabel: Record<ActivityType, string> = {
  Call: 'Gọi điện', Email: 'Email', Meeting: 'Họp', Visit: 'Thăm khách', Task: 'Công việc',
}
export const activityStatusLabel: Record<ActivityStatus, string> = {
  Planned: 'Dự kiến', Completed: 'Hoàn thành', Cancelled: 'Đã huỷ',
}
export const priorityLabel: Record<Priority, string> = { Low: 'Thấp', Normal: 'Bình thường', High: 'Cao', Urgent: 'Khẩn' }

export const customerStatuses = Object.keys(customerStatusLabel) as CustomerStatus[]
export const customerTypes = Object.keys(customerTypeLabel) as CustomerType[]
export const sources = Object.keys(sourceLabel) as LeadSource[]
export const stages = Object.keys(stageLabel) as OpportunityStage[]
export const quoteStatuses = Object.keys(quoteStatusLabel) as QuoteStatus[]
export const contractStatuses = Object.keys(contractStatusLabel) as ContractStatus[]
export const paymentStatuses = Object.keys(paymentStatusLabel) as PaymentStatus[]
export const activityTypes = Object.keys(activityTypeLabel) as ActivityType[]
export const activityStatuses = Object.keys(activityStatusLabel) as ActivityStatus[]
export const priorities = Object.keys(priorityLabel) as Priority[]

export type Tone = 'gray' | 'blue' | 'green' | 'amber' | 'red' | 'purple'
const tones: Record<string, Tone> = {
  Lead: 'gray', Prospect: 'blue', Customer: 'green', Churned: 'red',
  Draft: 'gray', PendingApproval: 'amber', Sent: 'blue', Accepted: 'green', Rejected: 'red', Expired: 'amber',
  None: 'gray', Pending: 'amber', Approved: 'green',
  Paid: 'green', Overdue: 'red',
  PendingSignature: 'amber', Active: 'green', Completed: 'purple', Terminated: 'red',
  Planned: 'blue', Cancelled: 'gray',
  Prospecting: 'gray', Qualification: 'blue', Proposal: 'purple', Negotiation: 'amber', Won: 'green', Lost: 'red',
  Low: 'gray', Normal: 'blue', High: 'amber', Urgent: 'red',
  Admin: 'purple', Manager: 'blue', Sales: 'green',
  ActiveState: 'green', InactiveState: 'gray',
  Note: 'purple',
}
export const toneOf = (value: string): Tone => tones[value] ?? 'gray'
