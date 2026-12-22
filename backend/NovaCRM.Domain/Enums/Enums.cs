namespace NovaCRM.Domain.Enums;

public enum CustomerType { Individual = 1, Company = 2 }

/// <summary>Lead = tiềm năng, Prospect = đang chăm sóc, Customer = đã mua, Churned = ngừng hợp tác.</summary>
public enum CustomerStatus { Lead = 1, Prospect = 2, Customer = 3, Churned = 4 }

public enum LeadSource { Website = 1, Referral = 2, SocialMedia = 3, Event = 4, ColdCall = 5, Advertising = 6, Other = 7 }

public enum OpportunityStage { Prospecting = 1, Qualification = 2, Proposal = 3, Negotiation = 4, Won = 5, Lost = 6 }

public enum QuoteStatus { Draft = 1, Sent = 2, Accepted = 3, Rejected = 4, Expired = 5, PendingApproval = 6 }

public enum QuoteApprovalStatus { None = 0, Pending = 1, Approved = 2, Rejected = 3 }

public enum ContractStatus { Draft = 1, PendingSignature = 2, Active = 3, Completed = 4, Terminated = 5 }

public enum PaymentStatus { Pending = 1, Paid = 2, Overdue = 3, Cancelled = 4 }

public enum ActivityType { Call = 1, Email = 2, Meeting = 3, Visit = 4, Task = 5 }

public enum ActivityStatus { Planned = 1, Completed = 2, Cancelled = 3 }

public enum Priority { Low = 1, Normal = 2, High = 3, Urgent = 4 }
