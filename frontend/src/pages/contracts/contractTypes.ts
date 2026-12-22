import type { ContractPayment, ContractStatus } from '../../api/types'
import { toDateInput } from '../../format'

export type ContractDetailTab = 'info' | 'payments' | 'files' | 'notes'

export type ContractForm = {
  id: string | null
  status?: ContractStatus
  customerId: string
  customerName: string
  opportunityId: string
  title: string
  value: string
  startDate: string
  endDate: string
  signedDate: string
  paymentTerms: string
  notes: string
  rowVersion?: string | null
}

export type PaymentForm = {
  title: string
  amount: string
  dueDate: string
  invoiceNumber: string
  notes: string
}

export type MarkPayTarget = {
  payment: ContractPayment
  paidDate: string
  paymentMethod: string
  invoiceNumber: string
}

export const newContractForm = (): ContractForm => {
  const today = new Date()
  const nextYear = new Date(today)
  nextYear.setFullYear(nextYear.getFullYear() + 1)
  return {
    id: null,
    customerId: '',
    customerName: '',
    opportunityId: '',
    title: '',
    value: '',
    startDate: toDateInput(today),
    endDate: toDateInput(nextYear),
    signedDate: '',
    paymentTerms: '',
    notes: '',
  }
}
