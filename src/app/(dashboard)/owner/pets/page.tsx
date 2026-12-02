'use client'

import { useState, useEffect, useCallback, useMemo, Suspense, useTransition, Fragment } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import styles from './page.module.css'
import { createClient } from '@/lib/supabase/client'
import {
    createPet,
    updatePet,
    deletePet,
    getHotelHistory,
    getCrecheHistory
} from '@/app/actions/pet'
import { getPetAppointmentsByCategory } from '@/app/actions/appointment'
import { getPetAssessment } from '@/app/actions/petAssessment'
import PetAssessmentForm from '@/components/PetAssessmentForm'
import { getPetPackagesWithUsage, sellPackageToPet, cancelCustomerPackage, reschedulePackageSession } from '@/app/actions/package'
import { getPetshopHistory, payPetshopSale } from '@/app/actions/petshop'
import {
    getVeterinarians,
    getVetConsultations,
    createVetConsultation,
    updateVetConsultation,
    deleteVetConsultation,
    getVetRecords,
    createVetRecord,
    startConsultation,
    createBlankConsultation,
    getVetAlertsByPet,
    getVetExamTypes,
    getVetExams,
    createVetExam,
    deleteVetExam,
    updateExamPayment,
    getPrescriptionsByPet,
    deletePrescription,
    getOrganizationDetails
} from '@/app/actions/veterinary'
import {
    getPetVaccinations, 
    applyVaccine, 
    deletePetVaccination, 
    updatePetVaccination,
    getVaccines as getVaccineCatalog,
    getVaccineBatches
} from '@/app/actions/vaccine'
import { getLabRequests, createLabRequest, getLabExamsListMinimal } from '@/app/actions/lab-actions'
import LabResultModal from '@/components/LabResultModal'
import { 
    getPetSubscriptions, 
    subscribePetToMensalidade, 
    cancelSubscription as cancelSubAction,
    pauseSubscription,
    updateSubscriptionContract,
    getSubscriptionPlans,
    getActiveSubscriptions
} from '@/app/actions/subscription'
import ConsultationModal from '@/components/modules/ConsultationModal'
import PrescriptionModal from '@/components/modules/PrescriptionModal'
import PageHelpModal from '@/components/ui/PageHelpModal'
import Pagination from '@/components/ui/Pagination'
import { getPetAdmissionsHistory, getAllAdmissionMedications } from '@/app/actions/hospital'
import InternmentRecordModal from '@/components/InternmentRecordModal'
import ImageUpload from '@/components/ImageUpload'
import FileUpload from '@/components/ui/FileUpload'
import ExamPaymentControls from '@/components/ExamPaymentControls'
import PlanGuard from '@/components/modules/PlanGuard'
import ErrorBoundary from '@/components/ui/ErrorBoundary'
import DateInput from '@/components/ui/DateInput'
import FinanceiroPaymentModal from '@/components/FinanceiroPaymentModal'
import InputMasked from '@/components/ui/InputMasked'
import PaymentManager from '@/components/finance/PaymentManager'
import { maskDate, parseDateToISO } from '@/utils/masks'
import { 
    X, 
    User, 
    Calendar, 
    Dog, 
    History, 
    ClipboardCheck, 
    Package, 
    Activity, 
    Stethoscope, 
    FileText,
    Syringe,
    CreditCard,
    Scissors,
    ShieldAlert,
    Building2,
    DownloadCloud,
    Edit2,
    Trash2,
    DollarSign
} from 'lucide-react'
import { jsPDF } from 'jspdf'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'

import { useDebounce } from '@/hooks/useDebounce'
import TutorSearchSelect from '@/components/ui/TutorSearchSelect'
import { getBestWhatsAppPhone } from '@/utils/formatters'


interface Pet {
    id: string
    name: string
    species: string
    breed?: string
    gender: string
    size: string
    weight_kg?: number
    birth_date?: string
    is_neutered: boolean
    is_adapted?: boolean
    existing_conditions?: string
    vaccination_up_to_date: boolean
    photo_url?: string
    color?: string
    characteristics?: string
    customer_id: string
    is_deceased?: boolean
    customers: {
        id: string
        name: string
        org_id: string
        phone_1: string | null
        phone_2?: string | null
        cpf_cnpj?: string | null
        address?: string | null
        neighborhood?: string | null
        city?: string | null
        cep?: string | null
        physical_file_number?: string | null
    }
}

function PetsContent() {
    // The provided snippet for console.log seems to be intended for the `updatePet` action function,
    // which is imported from '@/app/actions/pet'. Placing it directly here with `formData`
    // would result in a syntax error as `formData` is not defined in this scope.
    // If you wish to debug the `updatePet` action, please add the console.log inside the `updatePet`
    // function definition in `app/actions/pet.ts`.
    // For now, I will skip adding the console.log as it would break the current file.

    const supabase = createClient()
    const router = useRouter()
    const searchParams = useSearchParams()

    const [pets, setPets] = useState<Pet[]>([])
    const [customers, setCustomers] = useState<{ id: string, name: string, phone_1: string | null }[]>([])
    const [loading, setLoading] = useState(true)
    const [isPending, startTransition] = useTransition()
    const [showModal, setShowModal] = useState(false)
    const [selectedPet, setSelectedPet] = useState<Pet | null>(null)
    const [searchTerm, setSearchTerm] = useState('')
    const [activeTab, setActiveTab] = useState<'active' | 'deceased'>('active')
    const debouncedSearchTerm = useDebounce(searchTerm, 500)

    // Pagination & Sorting state
    const [currentPage, setCurrentPage] = useState(1)
    const [pageSize, setPageSize] = useState(20)
    const [totalCount, setTotalCount] = useState(0)
    const [sortBy, setSortBy] = useState<'file_asc' | 'file_desc' | 'name_asc' | 'name_desc'>('file_asc')

    // Reset to page 1 on filter/tab changes
    useEffect(() => {
        setCurrentPage(1)
    }, [activeTab, debouncedSearchTerm, sortBy, pageSize])

    const [planFeatures, setPlanFeatures] = useState<string[]>([])
    const [vetAlertsForPet, setVetAlertsForPet] = useState<any[]>([])

    // Veterinary State
    const [vetConsultations, setVetConsultations] = useState<any[]>([])
    const [vetRecords, setVetRecords] = useState<any[]>([])
    const [veterinarians, setVeterinarians] = useState<any[]>([])
    const [currentVet, setCurrentVet] = useState<any>(null)
    const [showConsultationModal, setShowConsultationModal] = useState(false)
    const [activeConsultation, setActiveConsultation] = useState<any | null>(null)
    const [showPrescriptionModal, setShowPrescriptionModal] = useState(false)
    const [prescriptions, setPrescriptions] = useState<any[]>([])
    const [userRole, setUserRole] = useState<string | null>(null)

    // Other State
    const [availablePackages, setAvailablePackages] = useState<any[]>([])
    const [selectedPackageId, setSelectedPackageId] = useState('')
    const [isSelling, setIsSelling] = useState(false)
    const [petPackages, setPetPackages] = useState<any[]>([])
    const [showPackagePaymentModal, setShowPackagePaymentModal] = useState(false)
    const [selectedPackageToPay, setSelectedPackageToPay] = useState<any | null>(null)
    const [hotelHistory, setHotelHistory] = useState<any[]>([])
    const [crecheHistory, setCrecheHistory] = useState<any[]>([])
    const [petshopHistory, setPetshopHistory] = useState<any[]>([])
    const [groomingHistory, setGroomingHistory] = useState<any[]>([])
    const [hospitalHistory, setHospitalHistory] = useState<any[]>([])
    const [petExams, setPetExams] = useState<any[]>([])
    const [examTypes, setExamTypes] = useState<any[]>([])
    const [showHospitalModal, setShowHospitalModal] = useState(false)
    const [activeAdmission, setActiveAdmission] = useState<any | null>(null)
    const [admissionMeds, setAdmissionMeds] = useState<any[]>([])
    const [petAssessment, setPetAssessment] = useState<any>(null)
    const [petVaccinations, setPetVaccinations] = useState<any[]>([])
    const [showPaymentVaccineId, setShowPaymentVaccineId] = useState<string | null>(null)
    const [vaccineCatalog, setVaccineCatalog] = useState<any[]>([])

    // Vaccination Form States
    const [showManualVaccineForm, setShowManualVaccineForm] = useState(false)
    const [showCatalogVaccineForm, setShowCatalogVaccineForm] = useState(false)
    const [vaccineFormDate, setVaccineFormDate] = useState('')
    const [vaccineFormExpiry, setVaccineFormExpiry] = useState('')
    const [selectedVaccineForApp, setSelectedVaccineForApp] = useState<any>(null)
    const [selectedBatchForApp, setSelectedBatchForApp] = useState<any>(null)
    const [availableBatches, setAvailableBatches] = useState<any[]>([])
    const [editingVaccination, setEditingVaccination] = useState<any | null>(null)

    // Subscription State
    const [petSubscriptions, setPetSubscriptions] = useState<any[]>([])
    const [subscriptionPlans, setSubscriptionPlans] = useState<any[]>([])
    const [showSubscribeModal, setShowSubscribeModal] = useState(false)
    const [subSelectedDays, setSubSelectedDays] = useState<number[]>([])
    const [subSelectedTime, setSubSelectedTime] = useState('09:00')
    const [subSelectedPlanId, setSubSelectedPlanId] = useState('')
    const [subSchedules, setSubSchedules] = useState<Record<string, { days: number[], time: string }>>({})
    const [isSubscribing, setIsSubscribing] = useState(false)
    const [showSubPaymentId, setShowSubPaymentId] = useState<string | null>(null)
    const [showSubSessionsId, setShowSubSessionsId] = useState<string | null>(null)
    const [editingSubId, setEditingSubId] = useState<string | null>(null)
    const [editSubDays, setEditSubDays] = useState<number[]>([])
    const [editSubTime, setEditSubTime] = useState<string>('09:00')
    const [editSubUpdateFutureSessions, setEditSubUpdateFutureSessions] = useState(true)
    const [reschedulingSession, setReschedulingSession] = useState<any | null>(null)
    const [rescheduleDateTime, setRescheduleDateTime] = useState<string>('')

    // Laboratório & Exames Unificados State
    const [petLabRequests, setPetLabRequests] = useState<any[]>([])
    const [catalogLabExams, setCatalogLabExams] = useState<any[]>([])
    const [selectedLabRequestId, setSelectedLabRequestId] = useState<string | null>(null)
    const [selectedLabReadOnly, setSelectedLabReadOnly] = useState<boolean>(true)
    const [solicitExamType, setSolicitExamType] = useState<'lab' | 'external'>('lab')
    const [solicitExamLabId, setSolicitExamLabId] = useState<string>('')
    const [solicitExamNotes, setSolicitExamNotes] = useState<string>('')
    const [solicitingExam, setSolicitingExam] = useState<boolean>(false)

    const safeFormatDate = (dateVal?: any, formatString?: string) => {
        if (!dateVal) return '-'
        try {
            const rawStr = String(dateVal).trim()
            if (!rawStr || rawStr === 'null' || rawStr === 'undefined') return '-'
            const cleanStr = rawStr.includes('T') ? rawStr : `${rawStr}T12:00:00`
            const d = new Date(cleanStr)
            if (isNaN(d.getTime())) return '-'
            if (formatString) {
                return format(d, formatString)
            }
            return d.toLocaleDateString('pt-BR')
        } catch {
            return '-'
        }
    }

    const safeFormatDateTime = (dateVal?: any) => {
        if (!dateVal) return '-'
        try {
            const rawStr = String(dateVal).trim()
            if (!rawStr || rawStr === 'null' || rawStr === 'undefined') return '-'
            const d = new Date(rawStr)
            if (isNaN(d.getTime())) return '-'
            return `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
        } catch {
            return '-'
        }
    }

    const combinedPetExams = useMemo(() => {
        const labItems = (petLabRequests || []).map(r => ({
            id: r.id,
            source: 'lab',
            name: r.lab_exams?.name || 'Exame Laboratorial',
            category: r.lab_exams?.category || 'Laboratório',
            date: r.requested_at,
            status: r.status,
            raw: r
        }))
        const extItems = (petExams || []).map(e => ({
            id: e.id,
            source: 'external',
            name: e.exam_type_name || 'Exame Externo / Imagem',
            category: 'Imagem / Externo',
            date: e.exam_date,
            status: e.file_url ? 'completed' : 'pending',
            raw: e
        }))
        return [...labItems, ...extItems].sort((a, b) => {
            const timeA = a.date ? new Date(a.date).getTime() : 0
            const timeB = b.date ? new Date(b.date).getTime() : 0
            return (isNaN(timeB) ? 0 : timeB) - (isNaN(timeA) ? 0 : timeA)
        })
    }, [petLabRequests, petExams])

    const isReadOnly = !currentVet && (userRole === 'owner' || userRole === 'admin' || userRole === 'superadmin' || userRole === 'staff')

    // Accordion State
    const [accordions, setAccordions] = useState({
        details: false,
        packages: false,
        subscriptions: false,
        creche: false,
        hotel: false,
        assessment: false,
        vaccines: false,
        petshop: false,
        medical: false,
        prescriptions: false,
        exams: false,
        vetAlerts: false,
        hospital: false,
        grooming: false
    })

    const calculateAge = (birthDate?: string) => {
        if (!birthDate) return 'N/A'
        try {
            const str = String(birthDate).trim()
            const cleanStr = str.includes('T') ? str : `${str}T12:00:00`
            const birth = new Date(cleanStr)
            if (isNaN(birth.getTime())) return 'N/A'
            const now = new Date()
            let years = now.getFullYear() - birth.getFullYear()
            let months = now.getMonth() - birth.getMonth()
            if (months < 0) {
                years--
                months += 12
            }
            if (years < 0) return '0 meses'
            if (years === 0) return `${months} meses`
            if (years === 1) return months > 0 ? `1 ano e ${months} m` : `1 ano`
            return `${years} anos`
        } catch {
            return 'N/A'
        }
    }

    const handleReprintPrescription = async (p: any) => {
        try {
            const { jsPDF } = await import('jspdf')
            const doc = new jsPDF()
            
            const org = await getOrganizationDetails()
            const tutor = (selectedPet as any)?.customers || (selectedPet as any)?.customer
            const tutorName = tutor?.name || 'Não informado'
            const tutorCpf = tutor?.cpf_cnpj || tutor?.cpf || 'Não informado'
            const tutorAddress = [tutor?.address, tutor?.neighborhood, tutor?.city, tutor?.cep].filter(Boolean).join(', ') || 'Não informado'
            
            const vetName = p.veterinarians?.name || 'Não informado'
            const vetCrmv = p.veterinarians?.crmv || 'Não informado'
            const vetCpf = p.veterinarians?.cpf || 'Não informado'
            
            const vias = p.is_controlled ? [
                "1ª VIA - ESTABELECIMENTO COMERCIAL (RETIDA)",
                "2ª VIA - PROPRIETÁRIO / TUTOR (ORIENTAÇÕES DE USO)",
                "3ª VIA - MÉDICO VETERINÁRIO EMITENTE (ARQUIVO)"
            ] : ["RECEITUÁRIO VETERINÁRIO"]
            
            const dateStr = new Date(p.created_at || p.consultation_date).toLocaleDateString('pt-BR')
            
            for (let i = 0; i < vias.length; i++) {
                if (i > 0) doc.addPage()
                
                let yPos = 20
                
                if (org?.logo_url) {
                    try {
                        doc.addImage(org.logo_url, 'PNG', 105 - 20, yPos, 40, 24, undefined, 'FAST')
                        yPos += 28
                    } catch (e) {
                        yPos += 5
                    }
                }
                
                doc.setFontSize(10)
                doc.setFont('helvetica', 'normal')
                doc.text(org?.name || 'Clínica Veterinária', 105, yPos, { align: 'center' })
                yPos += 5
                if (org?.phone) {
                    doc.text(`Telefone: ${org.phone} | Cidade: ${org.city || ''}`, 105, yPos, { align: 'center' })
                    yPos += 5
                }
                if (p.is_controlled && org?.mapa_registration) {
                    doc.text(`Registro MAPA: ${org.mapa_registration}`, 105, yPos, { align: 'center' })
                    yPos += 5
                }
                
                yPos += 5
                doc.setLineWidth(0.5)
                doc.line(20, yPos, 190, yPos)
                yPos += 10
                
                doc.setFontSize(p.is_controlled ? 14 : 16)
                doc.setFont('helvetica', 'bold')
                if (p.is_controlled) {
                    doc.text('RECEITUÁRIO DE CONTROLE ESPECIAL', 105, yPos, { align: 'center' })
                    yPos += 6
                    doc.setFontSize(12)
                    doc.text(`Nº CONTROLE: ${p.control_number}`, 105, yPos, { align: 'center' })
                    yPos += 10
                } else {
                    doc.text('RECEITUÁRIO VETERINÁRIO', 105, yPos, { align: 'center' })
                    yPos += 10
                }
                
                doc.setFontSize(10)
                doc.setFont('helvetica', 'bold')
                doc.text('PROPRIETÁRIO / TUTOR:', 20, yPos)
                doc.setFont('helvetica', 'normal')
                doc.text(`${tutorName} (CPF: ${tutorCpf})`, 70, yPos)
                yPos += 6
                
                if (p.is_controlled) {
                    doc.setFont('helvetica', 'bold')
                    doc.text('ENDEREÇO:', 20, yPos)
                    doc.setFont('helvetica', 'normal')
                    const splitAddress = doc.splitTextToSize(tutorAddress, 120)
                    doc.text(splitAddress, 70, yPos)
                    yPos += (splitAddress.length * 5) + 1
                }
                
                doc.setFont('helvetica', 'bold')
                doc.text('ANIMAL:', 20, yPos)
                doc.setFont('helvetica', 'normal')
                doc.text(`${selectedPet?.name || 'Desconhecido'} (${selectedPet?.species || ''} - ${selectedPet?.breed || ''})`, 70, yPos)
                doc.text(`Data: ${dateStr}`, 150, yPos)
                yPos += 10
                
                doc.line(20, yPos, 190, yPos)
                yPos += 10
                
                doc.setFontSize(11)
                doc.setFont('helvetica', 'bold')
                doc.text('Prescrição:', 20, yPos)
                yPos += 8
                
                doc.setFont('helvetica', 'normal')
                const splitPresc = doc.splitTextToSize(p.prescription_text || p.prescription, 170)
                doc.text(splitPresc, 20, yPos)
                
                const pageHeight = doc.internal.pageSize.height
                doc.line(60, pageHeight - 35, 150, pageHeight - 35)
                doc.setFontSize(10)
                doc.setFont('helvetica', 'bold')
                doc.text(`Dr(a). ${vetName}`, 105, pageHeight - 30, { align: 'center' })
                doc.setFont('helvetica', 'normal')
                if (p.is_controlled) {
                    doc.text(`CRMV: ${vetCrmv} | CPF: ${vetCpf}`, 105, pageHeight - 25, { align: 'center' })
                } else {
                    doc.text(`CRMV: ${vetCrmv}`, 105, pageHeight - 25, { align: 'center' })
                }
                
                doc.setFontSize(8)
                doc.setFont('helvetica', 'bold')
                doc.setTextColor(120, 120, 120)
                doc.line(20, pageHeight - 15, 190, pageHeight - 15)
                doc.text(vias[i], 105, pageHeight - 10, { align: 'center' })
                doc.setTextColor(0, 0, 0)
            }
            
            doc.save(`Receita_${selectedPet?.name || 'Pet'}_${dateStr.replace(/\//g, '-')}.pdf`)
        } catch (e) {
            console.error('Error reprinting PDF:', e)
            alert('Erro ao gerar PDF.')
        }
    }

    const toggleAccordion = async (key: keyof typeof accordions) => {
        setAccordions(prev => ({ ...prev, [key]: !prev[key] }))

        const isOpen = !accordions[key]
        if (isOpen && selectedPet) {
            if (key === 'assessment') {
                getPetAssessment(selectedPet.id).then(setPetAssessment)
            } else if (key === 'vaccines') {
                getPetVaccinations(selectedPet.id).then(setPetVaccinations)
                getVaccineCatalog().then(setVaccineCatalog)
            } else if (key === 'subscriptions') {
                getPetSubscriptions(selectedPet.id).then(setPetSubscriptions)
                getSubscriptionPlans().then(setSubscriptionPlans)
            } else if (key === 'creche') {
                getCrecheHistory(selectedPet.id).then(setCrecheHistory)
            } else if (key === 'hotel') {
                getHotelHistory(selectedPet.id).then(setHotelHistory)
            } else if (key === 'petshop') {
                getPetshopHistory(selectedPet.id).then(setPetshopHistory)
            } else if (key === 'grooming') {
                getPetAppointmentsByCategory(selectedPet.id, 'banho_tosa').then(setGroomingHistory)
            } else if (key === 'medical') {
                getVetConsultations(selectedPet.id).then(setVetConsultations)
                getVetRecords(selectedPet.id).then(setVetRecords)
            } else if (key === 'prescriptions') {
                getPrescriptionsByPet(selectedPet.id).then(res => { if (res.success) setPrescriptions(res.data) })
            } else if (key === 'hospital') {
                getPetAdmissionsHistory(selectedPet.id).then(setHospitalHistory)
            } else if (key === 'exams') {
                getVetExams(selectedPet.id).then(setPetExams)
                getVetExamTypes().then(setExamTypes)
                getLabRequests({ pet_id: selectedPet.id }).then(setPetLabRequests)
                getLabExamsListMinimal().then(setCatalogLabExams)
            }
        }
    }

    const fetchData = useCallback(async () => {
        try {
            setLoading(true)
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) return

            const { data: profile } = await supabase
                .from('profiles')
                .select('org_id, role')
                .eq('id', user.id)
                .single()

            if (!profile?.org_id) return

            // Resolvendo de forma paralela usando Promise.all para melhorar a performance da listagem
            const featuresPromise = profile.role === 'superadmin' ? Promise.resolve().then(() => {
                setPlanFeatures(['financeiro', 'petshop', 'creche', 'hospedagem', 'agenda', 'ponto', 'pacotes', 'servicos', 'pets', 'tutores', 'usuarios', 'clinica_vet', 'banho_tosa', 'hospital', 'assessment', 'nota_fiscal', 'cashback', 'mensalidades']);
            }) : supabase.from('organizations').select('saas_plans(features)').eq('id', profile.org_id).maybeSingle().then(({ data: org }) => {
                if (org?.saas_plans) setPlanFeatures((org.saas_plans as any).features || []);
            });

            // Constrói a query dos Pets com is_deceased
            let query = supabase.from('pets').select(`
                    id, name, species, breed, gender, size, weight_kg, birth_date, is_neutered,
                    existing_conditions, vaccination_up_to_date, customer_id, photo_url, is_adapted,
                    color, characteristics, is_deceased,
                    customers!inner ( id, name, org_id, phone_1, phone_2, cpf_cnpj, address, neighborhood, city, cep, physical_file_number )
                `, { count: 'exact' }).eq('customers.org_id', profile.org_id)

            if (activeTab === 'active') {
                query = query.or('is_deceased.is.null,is_deceased.eq.false')
            } else {
                query = query.eq('is_deceased', true)
            }

            const cleanSearch = (debouncedSearchTerm || '').replace(/['"(),]/g, ' ').trim()
            if (cleanSearch) {
                // Busca tutores correspondentes para incluir na pesquisa
                const { data: matchedCustomers } = await supabase
                    .from('customers')
                    .select('id')
                    .eq('org_id', profile.org_id)
                    .or(`name.ilike.%${cleanSearch}%,physical_file_number.ilike.%${cleanSearch}%`)
                
                const customerIds = (matchedCustomers || []).map(c => c.id)
                
                if (customerIds.length > 0) {
                    query = query.or(`name.ilike.%${cleanSearch}%,breed.ilike.%${cleanSearch}%,customer_id.in.(${customerIds.join(',')})`)
                } else {
                    query = query.or(`name.ilike.%${cleanSearch}%,breed.ilike.%${cleanSearch}%`)
                }
            }

            const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' })

            const sortPetsList = (list: any[]) => {
                return [...list].sort((a: any, b: any) => {
                    if (sortBy === 'file_asc' || sortBy === 'file_desc') {
                        const aVal = (a.customers?.physical_file_number || '').trim()
                        const bVal = (b.customers?.physical_file_number || '').trim()
                        // Itens sem ficha sempre vão para o final da lista em qualquer ordenação
                        if (!aVal && !bVal) {
                            return collator.compare(a.name || '', b.name || '')
                        }
                        if (!aVal) return 1
                        if (!bVal) return -1

                        const cmp = collator.compare(aVal, bVal)
                        if (cmp !== 0) return sortBy === 'file_asc' ? cmp : -cmp
                        return collator.compare(a.name || '', b.name || '')
                    } else if (sortBy === 'name_desc') {
                        return collator.compare(b.name || '', a.name || '')
                    } else {
                        return collator.compare(a.name || '', b.name || '')
                    }
                })
            }

            const petsPromise = query.limit(5000).then(async ({ data: petsData, error }: any) => {
                if (error) {
                    console.error('Erro na busca principal de pets, tentando fallback:', error.message)
                    // Fallback to query without is_deceased column or complex joins
                    let fallbackQuery = supabase.from('pets').select(`
                            id, name, species, breed, gender, size, weight_kg, birth_date, is_neutered,
                            existing_conditions, vaccination_up_to_date, customer_id, photo_url, is_adapted,
                            color, characteristics,
                            customers!inner ( id, name, org_id, phone_1, phone_2, cpf_cnpj, address, neighborhood, city, cep, physical_file_number )
                        `, { count: 'exact' }).eq('customers.org_id', profile.org_id)

                    if (cleanSearch) {
                        fallbackQuery = fallbackQuery.or(`name.ilike.%${cleanSearch}%,breed.ilike.%${cleanSearch}%`)
                    }

                    const { data: fallbackData } = await fallbackQuery.limit(5000)
                    const sorted = sortPetsList(fallbackData || [])
                    setTotalCount(sorted.length)
                    const from = (currentPage - 1) * pageSize
                    const to = from + pageSize
                    setPets((sorted.slice(from, to) as unknown as Pet[]) || [])
                } else if (petsData) {
                    const sorted = sortPetsList(petsData)
                    setTotalCount(sorted.length)
                    const from = (currentPage - 1) * pageSize
                    const to = from + pageSize
                    setPets((sorted.slice(from, to) as unknown as Pet[]) || [])
                }
            })

            const customersPromise = supabase.from('customers').select('id, name, phone_1, physical_file_number').eq('org_id', profile.org_id).order('name').then(({ data: customersData }) => {
                if (customersData) setCustomers(customersData as any)
            })

            const packagesPromise = supabase.from('service_packages').select('id, name, total_price, description, validity_type, validity_weeks').eq('org_id', profile.org_id).eq('is_active', true).order('total_price').then(({ data: packagesData }) => {
                if (packagesData) setAvailablePackages(packagesData)
            })

            const vetsPromise = getVeterinarians().then(vetsData => {
                setVeterinarians(vetsData)
                const currentVetAccount = vetsData.find(v => (v as any).user_id === user.id)
                if (currentVetAccount) setCurrentVet(currentVetAccount)
            })

            if (profile) setUserRole(profile.role)

            await Promise.all([featuresPromise, petsPromise, customersPromise, packagesPromise, vetsPromise])

        } catch (error) {
            console.error('Erro ao buscar dados:', error)
        } finally {
            setLoading(false)
        }
    }, [debouncedSearchTerm, activeTab, currentPage, pageSize, sortBy])

    useEffect(() => {
        fetchData()
    }, [fetchData])

    const handleSelectPet = useCallback(async (pet: Pet) => {
        setSelectedPet(pet)
        setAccordions({
            details: false, packages: false, subscriptions: false, creche: false, hotel: false,
            assessment: false, vaccines: false, petshop: false,
            medical: false, prescriptions: false, exams: false, vetAlerts: false, hospital: false,
            grooming: false
        })
        setPetAssessment(null)
        setShowModal(true)
    }, [])

    const handleNewPet = () => {
        setSelectedPet(null)
        setPetAssessment(null)
        setAccordions({
            details: true, packages: false, subscriptions: false, creche: false, hotel: false,
            assessment: false, vaccines: false, petshop: false,
            medical: false, prescriptions: false, exams: false, vetAlerts: false, hospital: false,
            grooming: false
        })
        setShowModal(true)
    }

    const generatePetPDF = (pet: Pet) => {
        const doc = new jsPDF({
            orientation: 'l',
            unit: 'mm',
            format: [228.6, 152.4] // 9x6 inches
        })

        const formatCPF = (val?: string | null) => {
            if (!val) return 'Não informado'
            const clean = val.replace(/\D/g, '')
            if (clean.length === 11) {
                return clean.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
            }
            return val
        }

        // Margins and styling
        const margin = 10
        
        // DATA SECTION - ALL BLACK
        doc.setFontSize(9) // Smaller font for more compactness
        doc.setTextColor(0, 0, 0)
        
        let y = 10 // Start higher
        const col1 = margin
        const col2 = 120

        // TUTOR INFO
        doc.setFont('helvetica', 'bold')
        doc.text('DADOS DO TUTOR', col1, y)
        
        // Ficha nº in the top-right corner
        doc.text(`Ficha nº: ${pet.customers?.physical_file_number || '-'}`, 218.6, y, { align: 'right' })
        
        y += 5
        doc.setFont('helvetica', 'normal')
        
        // Row 1
        doc.text(`Nome: ${pet.customers?.name || 'Não informado'}`, col1, y)
        doc.text(`CPF: ${formatCPF(pet.customers?.cpf_cnpj)}`, col2, y)
        y += 5
        
        // Row 2
        doc.text(`Tel: ${pet.customers?.phone_1 || 'Não informado'}`, col1, y)
        
        const addrParts: string[] = []
        if (pet.customers?.address) addrParts.push(pet.customers.address)
        if (pet.customers?.neighborhood) addrParts.push(pet.customers.neighborhood)
        if (pet.customers?.city) addrParts.push(pet.customers.city)
        if (pet.customers?.cep) addrParts.push(`CEP: ${pet.customers.cep}`)
        const fullAddress = addrParts.join(', ') || 'Não informado'
        
        const addressLines = doc.splitTextToSize(`Endereço: ${fullAddress}`, 98)
        doc.text(addressLines, col2, y)
        
        y += 8
        
        // PET INFO
        doc.setFont('helvetica', 'bold')
        doc.text('DADOS DO PET', col1, y)
        y += 5
        doc.setFont('helvetica', 'normal')
        
        // Row 1
        doc.text(`Nome: ${pet.name}`, col1, y)
        doc.text(`Espécie: ${pet.species === 'dog' ? 'Cão' : pet.species === 'cat' ? 'Gato' : 'Outro'}`, col2, y)
        y += 5
        
        // Row 2
        doc.text(`Raça: ${pet.breed || 'SRD'}`, col1, y)
        doc.text(`Sexo: ${pet.gender === 'male' ? 'Macho' : 'Fêmea'}`, col2, y)
        y += 5

        // Row 3
        const age = calculateAge(pet.birth_date)
        doc.text(`Idade: ${age}`, col1, y)
        doc.text(`Porte: ${pet.size === 'small' ? 'Pequeno' : pet.size === 'medium' ? 'Médio' : pet.size === 'large' ? 'Grande' : 'Gigante'}`, col2, y)
        y += 5

        // Row 4
        doc.text(`Cor: ${pet.color || 'Não informada'}`, col1, y)
        doc.text(`Castrado: ${pet.is_neutered ? 'Sim' : 'Não'}`, col2, y)
        y += 6

        // Print / Auto-open print dialog
        doc.autoPrint()
        const pdfBlob = doc.output('blob')
        const url = URL.createObjectURL(pdfBlob)
        window.open(url, '_blank')
    }

    const handleDelete = async () => {
        if (!selectedPet) return
        if (!confirm(`Tem certeza que deseja excluir o pet ${selectedPet.name}?`)) return

        const res = await deletePet(selectedPet.id)
        if (res.success) {
            alert(res.message)
            setShowModal(false)
            setSelectedPet(null)
            fetchData()
        } else {
            alert(res.message)
        }
    }
    const filteredPets = pets.filter(pet => {
        if (activeTab === 'active') {
            return !pet.is_deceased
        } else {
            return pet.is_deceased
        }
    })

    return (
        <div className={styles.container}>
            <div className={styles.header}>
                <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <h1 className={styles.title}>🐾 Gestão de Pets</h1>
                        <PageHelpModal topic="pets" />
                    </div>
                    <p className={styles.subtitle}>Gerencie os animais cadastrados no sistema</p>
                </div>
                <button className={styles.addButton} onClick={handleNewPet}>
                    + Novo Pet
                </button>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                    type="text"
                    placeholder="🔍 Buscar pet por nome, raça ou tutor/ficha..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className={styles.input}
                    style={{ flex: '1 1 300px', maxWidth: '100%' }}
                />

                <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as any)}
                    className={styles.input}
                    style={{ width: 'auto', minWidth: '220px' }}
                    title="Filtrar / Ordenar por"
                >
                    <option value="file_asc">🔢 Ficha nº (Crescente)</option>
                    <option value="file_desc">🔢 Ficha nº (Decrescente)</option>
                    <option value="name_asc">🔤 Nome do Pet (A - Z)</option>
                    <option value="name_desc">🔤 Nome do Pet (Z - A)</option>
                </select>
            </div>

            <Pagination
                currentPage={currentPage}
                totalPages={Math.ceil(totalCount / pageSize)}
                totalCount={totalCount}
                pageSize={pageSize}
                onPageChange={(p) => setCurrentPage(p)}
                onPageSizeChange={(s) => setPageSize(s)}
                itemLabel="pets"
            />

            {/* Abas de Pets Ativos / Falecidos */}
            <div style={{
                display: 'flex',
                gap: '0.5rem',
                marginBottom: '1.25rem',
                borderBottom: '1px solid rgba(226, 232, 240, 0.4)',
                paddingBottom: '0.5rem',
                width: '100%'
            }}>
                <button
                    onClick={() => setActiveTab('active')}
                    style={{
                        padding: '0.6rem 1.2rem',
                        fontSize: '0.95rem',
                        fontWeight: 600,
                        color: activeTab === 'active' ? '#e28743' : '#64748b',
                        background: activeTab === 'active' ? 'rgba(226, 135, 67, 0.1)' : 'transparent',
                        border: 'none',
                        borderRadius: '6px',
                        cursor: 'pointer',
                        transition: 'all 0.2s ease',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem'
                    }}
                >
                    <span>🐾</span> Pets Ativos
                </button>
                <button
                    onClick={() => setActiveTab('deceased')}
                    style={{
                        padding: '0.6rem 1.2rem',
                        fontSize: '0.95rem',
                        fontWeight: 600,
                        color: activeTab === 'deceased' ? '#ef4444' : '#64748b',
                        background: activeTab === 'deceased' ? 'rgba(239, 68, 68, 0.1)' : 'transparent',
                        border: 'none',
                        borderRadius: '6px',
                        cursor: 'pointer',
                        transition: 'all 0.2s ease',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem'
                    }}
                >
                    <span>🖤</span> Memorial (Falecidos)
                </button>
            </div>

            <div className={styles.tableContainer}>
                <table className={styles.table}>
                    <thead>
                        <tr>
                            <th>Pet</th>
                            <th>Tutor</th>
                            <th>Info</th>
                            <th>Idade</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredPets.length === 0 ? (
                            <tr>
                                <td colSpan={4} style={{ textAlign: 'center', padding: '3rem 1.5rem', color: '#64748b' }}>
                                    <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>
                                        {activeTab === 'active' ? '🐾' : '👼 🖤'}
                                    </div>
                                    <div style={{ fontWeight: 600, fontSize: '1.1rem', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                                        {activeTab === 'active' ? 'Nenhum pet ativo encontrado' : 'Nenhum pet no memorial'}
                                    </div>
                                    <div style={{ fontSize: '0.85rem', opacity: 0.8 }}>
                                        {activeTab === 'active' ? 'Cadastre um novo pet para começar.' : 'Pets marcados como falecidos aparecerão aqui com todo o seu histórico preservado.'}
                                    </div>
                                </td>
                            </tr>
                        ) : filteredPets.map(pet => (
                            <tr key={pet.id} onClick={() => handleSelectPet(pet)} style={{ cursor: 'pointer' }}>
                                <td>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                        {pet.photo_url ? (
                                            <img src={pet.photo_url} alt={pet.name} style={{ width: 40, height: 40, borderRadius: '50%', objectFit: 'cover' }} />
                                        ) : (
                                            <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--bg-tertiary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.2rem' }}>
                                                {pet.species === 'cat' ? '🐱' : '🐶'}
                                            </div>
                                        )}
                                        <div>
                                            <div className={styles.itemName}>{pet.name} {pet.customers?.name && <span style={{ fontWeight: 400, opacity: 0.8 }}>({pet.customers.name})</span>}</div>
                                            <div className={styles.itemSub}>
                                                {pet.breed || 'SRD'} {pet.color && `• ${pet.color}`}
                                                {pet.customers?.physical_file_number && (
                                                    <span style={{ 
                                                        marginLeft: '0.5rem',
                                                        padding: '0.1rem 0.4rem', 
                                                        borderRadius: '4px', 
                                                        fontSize: '0.7rem', 
                                                        fontWeight: 600,
                                                        backgroundColor: 'rgba(232, 130, 106, 0.15)', 
                                                        color: 'var(--primary)',
                                                        textTransform: 'uppercase',
                                                        border: '1px solid rgba(232, 130, 106, 0.2)'
                                                    }}>
                                                        Ficha: {pet.customers.physical_file_number}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </td>
                                <td>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                        {pet.customers?.name} <span style={{ opacity: 0.7, fontSize: '0.85rem' }}>({pet.name})</span>
                                        {(() => {
                                            const bestPhone = getBestWhatsAppPhone(pet.customers?.phone_1, pet.customers?.phone_2)
                                            const digits = bestPhone.replace(/\D/g, '')
                                            const waDigits = digits.startsWith('55') ? digits : `55${digits}`
                                            if (!digits) return null
                                            return (
                                            <a
                                                href={`https://wa.me/${waDigits}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                onClick={(e) => e.stopPropagation()}
                                                title="Abrir WhatsApp"
                                                style={{ 
                                                    display: 'flex', 
                                                    alignItems: 'center',
                                                    transition: 'transform 0.2s',
                                                }}
                                                onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.2)')}
                                                onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
                                            >
                                                <svg 
                                                    viewBox="0 0 24 24" 
                                                    width="16" 
                                                    height="16" 
                                                    fill="#25D366"
                                                    xmlns="http://www.w3.org/2000/svg"
                                                >
                                                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.438 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                                                </svg>
                                            </a>
                                            )
                                        })()}
                                    </div>
                                </td>
                                <td>{pet.gender === 'male' ? 'Macho' : 'Fêmea'} • {pet.size === 'small' ? 'Pequeno' : pet.size === 'medium' ? 'Médio' : pet.size === 'large' ? 'Grande' : 'Gigante'}</td>
                                <td>{calculateAge(pet.birth_date)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <Pagination
                currentPage={currentPage}
                totalPages={Math.ceil(totalCount / pageSize)}
                totalCount={totalCount}
                pageSize={pageSize}
                onPageChange={(p) => setCurrentPage(p)}
                onPageSizeChange={(s) => setPageSize(s)}
                itemLabel="pets"
            />

            {showModal && (
                <div className={styles.modalOverlay} onClick={() => setShowModal(false)}>
                    <div className={styles.modal} onClick={e => e.stopPropagation()}>
                        <button onClick={() => setShowModal(false)} className={styles.closeBtn}>
                            <X size={24} />
                        </button>
                        <div className={styles.modalHeader}>
                            <h2>
                                {selectedPet ? `Ficha Pet: ${selectedPet.name}` : 'Novo Pet'}
                                {selectedPet?.customers?.physical_file_number && (
                                    <span style={{ 
                                        fontSize: '0.85rem', 
                                        fontWeight: 600, 
                                        opacity: 0.9, 
                                        marginLeft: '0.75rem', 
                                        padding: '0.2rem 0.5rem', 
                                        borderRadius: '4px', 
                                        background: 'rgba(232, 130, 106, 0.15)', 
                                        color: 'var(--primary)',
                                        border: '1px solid rgba(232, 130, 106, 0.2)',
                                        display: 'inline-block',
                                        verticalAlign: 'middle'
                                    }}>
                                        Ficha nº: {selectedPet.customers.physical_file_number}
                                    </span>
                                )}
                                {selectedPet?.is_deceased && (
                                    <span style={{ 
                                        fontSize: '0.85rem', 
                                        fontWeight: 600, 
                                        opacity: 0.9, 
                                        marginLeft: '0.75rem', 
                                        padding: '0.2rem 0.5rem', 
                                        borderRadius: '4px', 
                                        background: 'rgba(239, 68, 68, 0.15)', 
                                        color: '#ef4444',
                                        border: '1px solid rgba(239, 68, 68, 0.2)',
                                        display: 'inline-block',
                                        verticalAlign: 'middle'
                                    }}>
                                        Faleceu 🖤
                                    </span>
                                )}
                            </h2>
                            {selectedPet && (
                                <button 
                                    className={styles.actionBtn} 
                                    onClick={() => generatePetPDF(selectedPet)}
                                    title="Imprimir Ficha PDF"
                                    style={{ padding: '0.5rem 1rem', display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(232, 130, 106, 0.1)', color: 'var(--primary)', border: '1px solid rgba(232, 130, 106, 0.2)', transition: 'all 0.2s ease', position: 'absolute', right: '4rem', top: '1.25rem' }}
                                    onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--primary)'; e.currentTarget.style.color = 'white'; }}
                                    onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(232, 130, 106, 0.1)'; e.currentTarget.style.color = 'var(--primary)'; }}
                                >
                                    <DownloadCloud size={18} />
                                    <span style={{ fontWeight: 600 }}>Imprimir Ficha</span>
                                </button>
                            )}
                        </div>

                        <div className={styles.modalContent}>
                            {selectedPet?.is_deceased && (
                                <div style={{
                                    backgroundColor: 'rgba(239, 68, 68, 0.08)',
                                    border: '1px solid rgba(239, 68, 68, 0.2)',
                                    borderRadius: '8px',
                                    padding: '0.75rem 1rem',
                                    marginBottom: '1rem',
                                    color: '#ef4444',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '0.5rem',
                                    fontSize: '0.9rem',
                                    fontWeight: 500
                                }}>
                                    <span>🖤</span> Este pet faleceu. A ficha está em modo memorial para preservação de todo o histórico.
                                </div>
                            )}

                            {/* DADOS CADASTRAIS */}
                            <div className={styles.accordionItem}>
                                <button type="button" onClick={() => toggleAccordion('details')} className={styles.accordionHeader}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                        <span style={{ fontSize: '18px' }}>🐶</span>
                                        <span>Dados Cadastrais</span>
                                    </div>
                                    <span>{accordions.details ? '−' : '+'}</span>
                                </button>
                                {accordions.details && (
                                    <div className={styles.accordionContent}>
                                        <form action={async (formData) => {
                                            const initialState = { message: '', success: false }
                                            const res = selectedPet ? await updatePet(initialState, formData) : await createPet(initialState, formData)
                                            if (res.success) {
                                                alert(res.message)
                                                setShowModal(false)
                                                fetchData()
                                            } else alert(res.message)
                                        }}>
                                            {selectedPet && <input type="hidden" name="id" value={selectedPet.id} />}
                                            <div className={styles.formGrid}>
                                                <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'center' }}>
                                                    <ImageUpload bucket="pets" url={selectedPet?.photo_url} onUpload={(url) => {
                                                        const el = document.getElementById('photo_url_inp') as HTMLInputElement
                                                        if (el) el.value = url
                                                    }} onRemove={() => {
                                                        const el = document.getElementById('photo_url_inp') as HTMLInputElement
                                                        if (el) el.value = ''
                                                    }} label="Foto do Pet" circle />
                                                    <input type="hidden" id="photo_url_inp" name="photo_url" defaultValue={selectedPet?.photo_url || ''} />
                                                </div>
                                                <div className={styles.formGroup} style={{ gridColumn: '1 / -1' }}>
                                                    <label>Tutor *</label>
                                                    <TutorSearchSelect 
                                                        name="customerId" 
                                                        defaultValue={selectedPet?.customer_id} 
                                                        initialTutors={customers} 
                                                        required 
                                                    />
                                                </div>
                                                <div className={styles.formGroup} style={{ gridColumn: '1 / -1' }}>
                                                    <label>Nome *</label>
                                                    <input name="name" className={styles.input} required defaultValue={selectedPet?.name || ''} />
                                                </div>
                                                <div className={styles.formGroup}>
                                                    <label>Espécie *</label>
                                                    <select name="species" className={styles.select} required defaultValue={selectedPet?.species || 'dog'}>
                                                        <option value="dog">Cão</option>
                                                        <option value="cat">Gato</option>
                                                        <option value="other">Outro</option>
                                                    </select>
                                                </div>
                                                <div className={styles.formGroup}>
                                                    <label>Raça</label>
                                                    <input name="breed" className={styles.input} defaultValue={selectedPet?.breed || ''} />
                                                </div>
                                                <div className={styles.formGroup}>
                                                    <label>Sexo *</label>
                                                    <select name="gender" className={styles.select} required defaultValue={selectedPet?.gender || 'male'}>
                                                        <option value="male">Macho</option>
                                                        <option value="female">Fêmea</option>
                                                    </select>
                                                </div>
                                                <div className={styles.formGroup}>
                                                    <label>Porte *</label>
                                                    <select name="size" className={styles.select} required defaultValue={selectedPet?.size || 'medium'}>
                                                        <option value="small">Pequeno</option>
                                                        <option value="medium">Médio</option>
                                                        <option value="large">Grande</option>
                                                        <option value="giant">Gigante</option>
                                                    </select>
                                                </div>
                                                <div className={styles.formGroup}>
                                                    <label>Nascimento</label>
                                                    <DateInput
                                                        name="birthDate"
                                                        className={styles.input}
                                                        defaultValue={selectedPet?.birth_date}
                                                    />
                                                </div>
                                                <div className={styles.formGroup}>
                                                    <label>Peso (kg)</label>
                                                    <input name="weight" type="number" step="0.1" className={styles.input} defaultValue={selectedPet?.weight_kg || ''} />
                                                </div>
                                                <div className={styles.formGroup}>
                                                    <label>Cor</label>
                                                    <input name="color" className={styles.input} defaultValue={selectedPet?.color || ''} />
                                                </div>
                                                <div className={styles.formGroup} style={{ gridColumn: '1 / -1' }}>
                                                    <label>Características / Observações</label>
                                                    <textarea name="characteristics" className={styles.input} rows={3} defaultValue={selectedPet?.characteristics || ''} style={{ resize: 'vertical' }} />
                                                </div>
                                                <div style={{ gridColumn: '1 / -1' }}>
                                                    <label><input type="checkbox" name="isNeutered" defaultChecked={selectedPet?.is_neutered} /> Castrado</label>
                                                    <label style={{ marginLeft: '1rem' }}><input type="checkbox" name="vaccination_up_to_date" defaultChecked={selectedPet?.vaccination_up_to_date} /> Vacinas em dia</label>
                                                    <label style={{ marginLeft: '1rem', color: 'var(--primary)' }}><input type="checkbox" name="is_adapted" defaultChecked={selectedPet?.is_adapted} /> Adaptado (Creche/Hotel)</label>
                                                    {selectedPet && (
                                                        <label style={{ marginLeft: '1rem', color: '#ef4444', fontWeight: 600 }}>
                                                            <input type="checkbox" name="is_deceased" defaultChecked={selectedPet?.is_deceased} /> Falecido 🖤
                                                        </label>
                                                    )}
                                                </div>
                                            </div>
                                            <div className={styles.formActions} style={{ marginTop: '1rem', display: 'flex', justifyContent: 'space-between' }}>
                                                {selectedPet && <button type="button" onClick={handleDelete} className={styles.deleteBtn}>Excluir</button>}
                                                <button type="submit" className={styles.submitButton}>{selectedPet ? 'Salvar' : 'Cadastrar'}</button>
                                            </div>
                                        </form>
                                    </div>
                                )}
                            </div>

                            {selectedPet && (
                                <>
                                    {/* CARTEIRA DE VACINAÇÃO */}
                                    <div className={styles.accordionItem}>
                                        <button type="button" onClick={() => toggleAccordion('vaccines')} className={styles.accordionHeader}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                                <span style={{ fontSize: '18px' }}>💉</span>
                                                <span>Carteira de Vacinação</span>
                                            </div>
                                            <span>{accordions.vaccines ? '−' : '+'}</span>
                                        </button>
                                {accordions.vaccines && (
                                    <div className={styles.accordionContent}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                                            <h4 style={{ margin: 0 }}>Histórico de Vacinas</h4>
                                            <div style={{ display: 'flex', gap: '8px' }}>
                                                <button 
                                                    className={styles.actionBtn}
                                                    onClick={() => {
                                                        setVaccineFormDate(new Date().toLocaleDateString('pt-BR'))
                                                        setVaccineFormExpiry('')
                                                        setShowManualVaccineForm(!showManualVaccineForm)
                                                        setShowCatalogVaccineForm(false)
                                                    }}
                                                    style={{ fontSize: '0.75rem', padding: '4px 8px' }}
                                                >
                                                    {showManualVaccineForm ? 'Cancelar' : 'Manual'}
                                                </button>
                                                <button 
                                                    className={styles.submitButton}
                                                    onClick={async () => {
                                                        setVaccineFormDate(new Date().toLocaleDateString('pt-BR'))
                                                        setVaccineFormExpiry('')
                                                        setShowCatalogVaccineForm(!showCatalogVaccineForm)
                                                        setShowManualVaccineForm(false)
                                                    }}
                                                    style={{ fontSize: '0.75rem', padding: '4px 12px' }}
                                                >
                                                    {showCatalogVaccineForm ? 'Cancelar' : '+ Aplicar Vacina'}
                                                </button>
                                            </div>
                                        </div>

                                        {/* Formulário Manual */}
                                        {showManualVaccineForm && (
                                            <div style={{ marginBottom: '1.5rem', padding: '1rem', background: 'var(--bg-tertiary)', borderRadius: '12px', border: '1px solid var(--border)' }}>
                                                <h5 style={{ margin: '0 0 1rem 0' }}>Registro Manual de Vacina</h5>
                                                <form action={async (formData) => {
                                                    const name = formData.get('manual_name') as string
                                                    const batch = formData.get('manual_batch') as string
                                                    const isoDate = parseDateToISO(vaccineFormDate)
                                                    const isoExpiry = parseDateToISO(vaccineFormExpiry)

                                                    if (!name || !isoExpiry) return alert('Nome e vencimento são obrigatórios.')

                                                    startTransition(async () => {
                                                        const res = await applyVaccine({
                                                            pet_id: selectedPet?.id,
                                                            is_manual: true,
                                                            manual_name: name,
                                                            manual_batch: batch || '',
                                                            application_date: isoDate,
                                                            expiry_date: isoExpiry
                                                        })
                                                        if (res.success) {
                                                            setShowManualVaccineForm(false)
                                                            getPetVaccinations(selectedPet!.id).then(setPetVaccinations)
                                                        } else alert(res.message)
                                                    })
                                                }}>
                                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                                        <div className={styles.formGroup}>
                                                            <label>Nome da Vacina *</label>
                                                            <input name="manual_name" className={styles.input} required />
                                                        </div>
                                                        <div className={styles.formGroup}>
                                                            <label>Lote (Opcional)</label>
                                                            <input name="manual_batch" className={styles.input} />
                                                        </div>
                                                        <div className={styles.formGroup}>
                                                            <label>Data Aplicação *</label>
                                                            <InputMasked mask={maskDate} value={vaccineFormDate} onChange={setVaccineFormDate} className={styles.input} required placeholder="DD/MM/AAAA" />
                                                        </div>
                                                        <div className={styles.formGroup}>
                                                            <label>Data Vencimento *</label>
                                                            <InputMasked mask={maskDate} value={vaccineFormExpiry} onChange={setVaccineFormExpiry} className={styles.input} required placeholder="DD/MM/AAAA" />
                                                        </div>
                                                    </div>
                                                    <button type="submit" className={styles.submitButton} style={{ marginTop: '1rem', width: '100%' }}>Salvar Registro Manual</button>
                                                </form>
                                            </div>
                                        )}

                                        {/* Formulário Catálogo */}
                                        {showCatalogVaccineForm && (
                                            <div style={{ marginBottom: '1.5rem', padding: '1rem', background: 'var(--bg-tertiary)', borderRadius: '12px', border: '1px solid var(--border)' }}>
                                                <h5 style={{ margin: '0 0 1rem 0' }}>Aplicar Vacina do Estoque</h5>
                                                <form action={async (formData) => {
                                                    const vId = formData.get('vaccine_id') as string
                                                    const bId = formData.get('batch_id') as string
                                                    const method = formData.get('payment_method') as string
                                                    const isoExpiry = parseDateToISO(vaccineFormExpiry)

                                                    if (!vId || !bId || !isoExpiry) return alert('Selecione todos os campos obrigatórios.')

                                                    const payment_status = method === 'pending' ? 'pending' : 'paid'
                                                    const final_method = method === 'pending' ? 'cash' : method // Fallback method if paid

                                                    startTransition(async () => {
                                                        const res = await applyVaccine({
                                                            pet_id: selectedPet?.id,
                                                            vaccine_id: vId,
                                                            vaccine_batch_id: bId,
                                                            application_date: new Date().toISOString(),
                                                            expiry_date: isoExpiry,
                                                            payment_method: final_method,
                                                            payment_status: payment_status
                                                        })
                                                        if (res.success) {
                                                            setShowCatalogVaccineForm(false)
                                                            getPetVaccinations(selectedPet!.id).then(setPetVaccinations)
                                                            alert(payment_status === 'pending' ? 'Vacina registrada como PENDENTE no financeiro!' : 'Vacina aplicada e financeiro atualizado!')
                                                        } else alert(res.message)
                                                    })
                                                }}>
                                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                                        <div className={styles.formGroup}>
                                                            <label>Escolha a Vacina *</label>
                                                            <select name="vaccine_id" className={styles.select} required onChange={async (e) => {
                                                                const vId = e.target.value
                                                                if (!vId) return setAvailableBatches([])
                                                                const batches = await getVaccineBatches(vId)
                                                                setAvailableBatches(batches.filter((b: any) => b.quantity > 0))
                                                            }}>
                                                                <option value="">Selecione...</option>
                                                                {vaccineCatalog.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                                                            </select>
                                                        </div>
                                                        <div className={styles.formGroup}>
                                                            <label>Lote em Estoque *</label>
                                                            <select name="batch_id" className={styles.select} required>
                                                                <option value="">Selecione...</option>
                                                                {availableBatches.map(b => <option key={b.id} value={b.id}>Lote {b.batch_number} ({b.quantity} un)</option>)}
                                                            </select>
                                                        </div>
                                                        <div className={styles.formGroup}>
                                                            <label>Data Vencimento *</label>
                                                            <InputMasked mask={maskDate} value={vaccineFormExpiry} onChange={setVaccineFormExpiry} className={styles.input} required placeholder="DD/MM/AAAA" />
                                                        </div>
                                                        <div className={styles.formGroup}>
                                                            <label>Pagamento *</label>
                                                            <select name="payment_method" className={styles.select} required>
                                                                <option value="pending">⏳ Pendente (Pagar depois)</option>
                                                                <option value="cash">💵 Dinheiro</option>
                                                                <option value="pix">💠 PIX</option>
                                                                <option value="credit">💳 Crédito</option>
                                                                <option value="debit">💳 Débito</option>
                                                            </select>
                                                        </div>
                                                    </div>
                                                    <button type="submit" className={styles.submitButton} style={{ marginTop: '1rem', width: '100%' }}>Confirmar Aplicação</button>
                                                </form>
                                            </div>
                                        )}

                                        {/* Formulário de Edição */}
                                        {editingVaccination && (
                                            <div style={{ marginBottom: '1.5rem', padding: '1rem', background: 'var(--bg-tertiary)', borderRadius: '12px', border: '1px solid var(--border)' }}>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                                                    <h5 style={{ margin: 0 }}>Editar Registro: {editingVaccination.name}</h5>
                                                    <button onClick={() => setEditingVaccination(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}>✕</button>
                                                </div>
                                                <form action={async (formData) => {
                                                    const appDate = formData.get('edit_date') as string
                                                    const expDate = formData.get('edit_expiry') as string
                                                    const notes = formData.get('edit_notes') as string

                                                    const res = await updatePetVaccination({
                                                        id: editingVaccination.id,
                                                        application_date: appDate,
                                                        expiry_date: expDate,
                                                        notes
                                                    })

                                                    if (res.success) {
                                                        alert(res.message)
                                                        setEditingVaccination(null)
                                                        getPetVaccinations(selectedPet!.id).then(setPetVaccinations)
                                                    } else {
                                                        alert(res.message)
                                                    }
                                                }}>
                                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                                                        <div>
                                                            <label style={{ display: 'block', fontSize: '0.75rem', marginBottom: '4px' }}>Data de Aplicação</label>
                                                            <DateInput value={vaccineFormDate} onChange={setVaccineFormDate} name="edit_date" required />
                                                        </div>
                                                        <div>
                                                            <label style={{ display: 'block', fontSize: '0.75rem', marginBottom: '4px' }}>Data de Vencimento</label>
                                                            <DateInput value={vaccineFormExpiry} onChange={setVaccineFormExpiry} name="edit_expiry" required />
                                                        </div>
                                                    </div>
                                                    <div style={{ marginBottom: '1rem' }}>
                                                        <label style={{ display: 'block', fontSize: '0.75rem', marginBottom: '4px' }}>Observações</label>
                                                        <textarea 
                                                            name="edit_notes" 
                                                            defaultValue={editingVaccination.notes}
                                                            className={styles.textarea} 
                                                            style={{ width: '100%', minHeight: '60px', padding: '8px', fontSize: '0.85rem' }}
                                                        />
                                                    </div>
                                                    <button type="submit" className={styles.submitButton} style={{ width: '100%' }}>Salvar Alterações</button>
                                                </form>
                                            </div>
                                        )}

                                        {petVaccinations.length === 0 ? (
                                            <p style={{ textAlign: 'center', color: '#64748b', fontSize: '0.875rem', padding: '1rem' }}>
                                                Nenhum registro de vacina encontrado.
                                            </p>
                                        ) : (
                                            <div style={{ display: 'grid', gap: '8px' }}>
                                                {petVaccinations.map(v => (
                                                    <Fragment key={v.id}>
                                                        <div style={{ background: 'var(--bg-tertiary)', padding: '12px', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                        <div>
                                                            <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>{v.name}</div>
                                                            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                                                                Lote: {v.batch_number || 'N/A'} • {v.application_date ? `Aplicada em: ${safeFormatDate(v.application_date)}` : 'Registro manual'}
                                                            </div>
                                                            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: (v.expiry_date && !isNaN(new Date(v.expiry_date).getTime()) && new Date(v.expiry_date) < new Date()) ? 'var(--status-canceled)' : 'var(--status-done)' }}>
                                                                Vencimento: {safeFormatDate(v.expiry_date)}
                                                            </div>
                                                        </div>
                                                        <div style={{ display: 'flex', gap: '8px' }}>
                                                            <button 
                                                                onClick={() => {
                                                                    setEditingVaccination(v)
                                                                    setVaccineFormDate(v.application_date)
                                                                    setVaccineFormExpiry(v.expiry_date)
                                                                    setShowManualVaccineForm(false)
                                                                    setShowCatalogVaccineForm(false)
                                                                }}
                                                                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-primary)' }}
                                                                title="Editar registro"
                                                            >
                                                                <Edit2 size={16} />
                                                            </button>
                                                            <button 
                                                                onClick={async () => {
                                                                    if(confirm('Excluir este registro?')) {
                                                                        const res = await deletePetVaccination(v.id)
                                                                        if(res.success) {
                                                                            getPetVaccinations(selectedPet!.id).then(setPetVaccinations)
                                                                            alert(res.message)
                                                                        }
                                                                    }
                                                                }}
                                                                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ef4444' }}
                                                                title="Excluir registro"
                                                            >
                                                                <Trash2 size={16} />
                                                            </button>
                                                            <button 
                                                                onClick={() => setShowPaymentVaccineId(showPaymentVaccineId === v.id ? null : v.id)}
                                                                style={{ background: 'none', border: 'none', cursor: 'pointer', color: showPaymentVaccineId === v.id ? 'var(--primary)' : 'var(--text-secondary)' }}
                                                                title="Gerenciar Pagamento"
                                                            >
                                                                <DollarSign size={16} />
                                                            </button>
                                                        </div>
                                                    </div>
                                                    {showPaymentVaccineId === v.id && (
                                                        <div style={{ padding: '0 12px 12px 12px', background: 'var(--bg-tertiary)', borderRadius: '0 0 12px 12px', border: '1px solid var(--border)', borderTop: 'none', marginTop: '-8px' }}>
                                                            <PaymentManager 
                                                                refId={v.id}
                                                                refType="vaccine"
                                                                totalDue={Number(v.price || 0)}
                                                                onStatusChange={() => getPetVaccinations(selectedPet!.id).then(setPetVaccinations)}
                                                            />
                                                        </div>
                                                    )}
                                                </Fragment>
                                            ))}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* FICHA MÉDICA */}
                            {planFeatures.includes('clinica_vet') && (
                                <div className={styles.accordionItem}>
                                    <button type="button" onClick={() => toggleAccordion('medical')} className={styles.accordionHeader}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                            <span style={{ fontSize: '18px' }}>🩺</span>
                                            <span>Ficha Médica (Consultas)</span>
                                        </div>
                                        <span>{accordions.medical ? '−' : '+'}</span>
                                    </button>
                                    {accordions.medical && (
                                        <div className={styles.accordionContent}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1rem', alignItems: 'center' }}>
                                                <h4 style={{ margin: 0 }}>Histórico de Atendimentos</h4>
                                                {!isReadOnly && (
                                                    <button className={styles.addButton} style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem' }} onClick={async () => {
                                                        if (!selectedPet) return
                                                        const res = await createBlankConsultation(selectedPet.id)
                                                        if (res.success) {
                                                            setActiveConsultation(res.data)
                                                            setShowConsultationModal(true)
                                                        }
                                                    }}>+ Nova Consulta</button>
                                                )}
                                            </div>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                                {vetConsultations.length === 0 ? <p>Nenhuma consulta registrada.</p> : vetConsultations.map(c => (
                                                    <div key={c.id} style={{ padding: '0.75rem', background: 'var(--bg-tertiary)', borderRadius: '8px', border: '1px solid var(--border)' }}>
                                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                            <div>
                                                                <strong>{safeFormatDate(c.consultation_date)} - {c.veterinarians?.name || 'VET'}</strong>
                                                                {c.is_controlled && (
                                                                    <span style={{ 
                                                                        fontSize: '0.7rem', 
                                                                        padding: '2px 6px', 
                                                                        borderRadius: '4px', 
                                                                        background: 'rgba(245,158,11,0.1)',
                                                                        color: '#f59e0b',
                                                                        marginLeft: '0.5rem',
                                                                        fontWeight: 600
                                                                    }}>
                                                                        CONTROLE ESPECIAL ({c.control_number})
                                                                    </span>
                                                                )}
                                                                <span style={{ 
                                                                    fontSize: '0.7rem', 
                                                                    padding: '2px 6px', 
                                                                    borderRadius: '4px', 
                                                                    background: c.payment_status === 'paid' ? 'rgba(16,185,129,0.1)' : c.payment_status === 'partial' ? 'rgba(245,158,11,0.1)' : 'rgba(239,68,68,0.1)',
                                                                    color: c.payment_status === 'paid' ? '#10b981' : c.payment_status === 'partial' ? '#f59e0b' : '#ef4444',
                                                                    marginLeft: '0.5rem',
                                                                    fontWeight: 600
                                                                }}>
                                                                    {c.payment_status === 'paid' ? 'PAGO' : c.payment_status === 'partial' ? 'PARCIAL' : 'PENDENTE'}
                                                                </span>
                                                            </div>
                                                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                                                                {c.prescription && (
                                                                    <button className={styles.actionBtn} style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem' }} onClick={() => handleReprintPrescription(c)}>Receita</button>
                                                                )}
                                                                <button className={styles.actionBtn} style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem' }} onClick={() => { setActiveConsultation(c); setShowConsultationModal(true); }}>Abrir</button>
                                                            </div>
                                                        </div>
                                                        <p style={{ fontSize: '0.85rem', margin: '0.25rem 0' }}>{c.reason}</p>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* RECEITAS MÉDICAS (AVULSAS) ACCORDION */}
                            {planFeatures.includes('clinica_vet') && (
                                <div className={styles.accordionItem}>
                                    <button type="button" onClick={() => toggleAccordion('prescriptions')} className={styles.accordionHeader}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                            <span style={{ fontSize: '18px' }}>📄</span>
                                            <span>Receitas Médicas (Avulsas)</span>
                                        </div>
                                        <span>{accordions.prescriptions ? '−' : '+'}</span>
                                    </button>
                                    {accordions.prescriptions && (
                                        <div className={styles.accordionContent}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1rem', alignItems: 'center' }}>
                                                <h4 style={{ margin: 0 }}>Histórico de Receitas Emitidas</h4>
                                                {!isReadOnly && (
                                                    <button className={styles.addButton} style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem', background: 'var(--accent-primary)', border: 'none' }} onClick={() => {
                                                        if (!selectedPet) return
                                                        setShowPrescriptionModal(true)
                                                    }}>+ Nova Receita Avulsa</button>
                                                )}
                                            </div>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                                {prescriptions.length === 0 ? <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>Nenhuma receita emitida.</p> : prescriptions.map(p => (
                                                    <div key={p.id} style={{ padding: '0.75rem', background: 'var(--bg-tertiary)', borderRadius: '8px', border: '1px solid var(--border)' }}>
                                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                            <div>
                                                                <strong>{safeFormatDate(p.created_at)} - {p.veterinarians?.name || 'VET'}</strong>
                                                                {p.is_controlled && (
                                                                    <span style={{ 
                                                                        fontSize: '0.7rem', 
                                                                        padding: '2px 6px', 
                                                                        borderRadius: '4px', 
                                                                        background: 'rgba(245,158,11,0.1)',
                                                                        color: '#f59e0b',
                                                                        marginLeft: '0.5rem',
                                                                        fontWeight: 600
                                                                    }}>
                                                                        CONTROLE ESPECIAL ({p.control_number})
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                                                                <button className={styles.actionBtn} style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem' }} onClick={() => handleReprintPrescription(p)}>Imprimir</button>
                                                                {!isReadOnly && (
                                                                    <button className={styles.actionBtn} style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem', background: 'rgba(239,68,68,0.1)', color: '#ef4444', borderColor: 'rgba(239,68,68,0.2)' }} onClick={async () => {
                                                                        if (confirm('Deseja realmente excluir esta receita?')) {
                                                                            const res = await deletePrescription(p.id)
                                                                            if (res.success) {
                                                                                alert(res.message)
                                                                                getPrescriptionsByPet(selectedPet.id).then(r => { if (r.success) setPrescriptions(r.data) })
                                                                            } else {
                                                                                alert(res.message)
                                                                            }
                                                                        }
                                                                    }}>Excluir</button>
                                                                )}
                                                            </div>
                                                        </div>
                                                        <p style={{ fontSize: '0.85rem', margin: '0.5rem 0 0 0', whiteSpace: 'pre-line', color: 'var(--text-secondary)' }}>{p.prescription_text}</p>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* EXAMES UNIFICADOS */}
                            {planFeatures.includes('clinica_vet') && (
                                <div className={styles.accordionItem}>
                                    <button type="button" onClick={() => toggleAccordion('exams')} className={styles.accordionHeader}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                            <span style={{ fontSize: '18px' }}>🧪</span>
                                            <span>Exames (Laboratório & Imagem)</span>
                                        </div>
                                        <span>{accordions.exams ? '−' : '+'}</span>
                                    </button>
                                    {accordions.exams && (
                                        <div className={styles.accordionContent}>
                                            {/* FORMULARIO DE SOLICITAÇÃO UNIFICADO */}
                                            {(userRole === 'admin' || userRole === 'superadmin' || userRole === 'staff' || userRole === 'owner' || currentVet) && (
                                                <div style={{ marginBottom: '1.5rem', padding: '1.25rem', background: 'var(--bg-tertiary)', borderRadius: '12px', border: '1px solid var(--border)' }}>
                                                    <h4 style={{ margin: '0 0 1rem 0', fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-primary)' }}>
                                                        🧪 Solicitar Novo Exame do Pet
                                                    </h4>

                                                    {/* Chaveador de Tipo de Exame */}
                                                    <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
                                                        <button
                                                            type="button"
                                                            onClick={() => setSolicitExamType('lab')}
                                                            style={{
                                                                flex: 1, padding: '0.55rem', borderRadius: '8px', cursor: 'pointer', fontSize: '0.825rem', fontWeight: 700,
                                                                border: solicitExamType === 'lab' ? '2px solid var(--color-sky-dark, #00e4ce)' : '1px solid var(--border)',
                                                                background: solicitExamType === 'lab' ? 'rgba(0, 228, 206, 0.15)' : 'var(--bg-secondary)',
                                                                color: solicitExamType === 'lab' ? 'var(--color-sky-dark, #00e4ce)' : 'var(--text-secondary)'
                                                            }}
                                                        >
                                                            🔬 Laboratório Interno (Laudo no Sistema)
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setSolicitExamType('external')}
                                                            style={{
                                                                flex: 1, padding: '0.55rem', borderRadius: '8px', cursor: 'pointer', fontSize: '0.825rem', fontWeight: 700,
                                                                border: solicitExamType === 'external' ? '2px solid var(--color-coral)' : '1px solid var(--border)',
                                                                background: solicitExamType === 'external' ? 'rgba(240, 140, 152, 0.15)' : 'var(--bg-secondary)',
                                                                color: solicitExamType === 'external' ? 'var(--color-coral)' : 'var(--text-secondary)'
                                                            }}
                                                        >
                                                            📷 Exame Externo / Imagem (Upload de PDF)
                                                        </button>
                                                    </div>

                                                    {solicitExamType === 'lab' ? (
                                                        /* FORMULARIO DE LABORATORIO INTERNO */
                                                        <form onSubmit={async (e) => {
                                                            e.preventDefault()
                                                            if (!solicitExamLabId) return alert('Selecione um exame do catálogo de laboratório.')
                                                            setSolicitingExam(true)
                                                            const formData = new FormData()
                                                            formData.append('pet_id', selectedPet!.id)
                                                            formData.append('exam_id', solicitExamLabId)
                                                            formData.append('notes', solicitExamNotes)

                                                            const res = await createLabRequest(formData)
                                                            setSolicitingExam(false)

                                                            if (res.success) {
                                                                alert('Exame laboratorial solicitado com sucesso!')
                                                                setSolicitExamLabId('')
                                                                setSolicitExamNotes('')
                                                                getLabRequests({ pet_id: selectedPet!.id }).then(setPetLabRequests)
                                                            } else {
                                                                alert(res.message || 'Erro ao solicitar exame')
                                                            }
                                                        }} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                                                            <div className={styles.formGroup}>
                                                                <label style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Exame do Catálogo de Laboratório *</label>
                                                                <select
                                                                    className={styles.select}
                                                                    required
                                                                    value={solicitExamLabId}
                                                                    onChange={(e) => setSolicitExamLabId(e.target.value)}
                                                                >
                                                                    <option value="">Selecione o Exame (Hemograma, Bioquímico...)</option>
                                                                    {catalogLabExams.map(item => (
                                                                        <option key={item.id} value={item.id}>
                                                                            🧪 {item.name} ({item.category}) - R$ {Number(item.base_price || 0).toFixed(2)}
                                                                        </option>
                                                                    ))}
                                                                </select>
                                                            </div>
                                                            <div className={styles.formGroup}>
                                                                <label style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Instruções da Amostra / Observações (Opcional)</label>
                                                                <input
                                                                    type="text"
                                                                    className={styles.input}
                                                                    placeholder="Ex: Jejum de 8h, Amostra em EDTA..."
                                                                    value={solicitExamNotes}
                                                                    onChange={(e) => setSolicitExamNotes(e.target.value)}
                                                                />
                                                            </div>
                                                            <button type="submit" disabled={solicitingExam} className={styles.addButton} style={{ width: '100%', marginTop: '0.3rem', fontWeight: 700 }}>
                                                                {solicitingExam ? 'Solicitando...' : '✓ Solicitar Exame no Laboratório'}
                                                            </button>
                                                        </form>
                                                    ) : (
                                                        /* FORMULARIO DE EXAME EXTERNO / IMAGEM */
                                                        <form action={async (formData) => {
                                                            const examTypeId = formData.get('exam_type_id') as string
                                                            const selectedType = examTypes.find(t => t.id === examTypeId)
                                                            if (!selectedType) return alert('Selecione um tipo de exame.')
                                                            
                                                            formData.append('exam_type_name', selectedType.name)
                                                            formData.append('price', selectedType.base_price.toString())
                                                            
                                                            const res = await createVetExam(formData)
                                                            if (res.success) {
                                                                alert('Exame de imagem/externo cadastrado com sucesso!')
                                                                getVetExams(selectedPet!.id).then(setPetExams)
                                                            } else alert(res.message)
                                                        }} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                                                            <input type="hidden" name="pet_id" value={selectedPet!.id} />
                                                            <div className={styles.formGroup}>
                                                                <label style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Tipo de Exame Externo / Imagem *</label>
                                                                <select name="exam_type_id" className={styles.select} required>
                                                                    <option value="">Selecione do catálogo (Ultrassom, RX, Tomografia...)</option>
                                                                    {examTypes.map(t => (
                                                                        <option key={t.id} value={t.id}>{t.name} (R$ {t.base_price.toFixed(2)})</option>
                                                                    ))}
                                                                </select>
                                                            </div>
                                                            <div className={styles.formGroup}>
                                                                <label style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Data da Solicitação</label>
                                                                <input type="date" name="exam_date" className={styles.input} defaultValue={new Date().toLocaleDateString('en-CA')} />
                                                            </div>
                                                            <button type="submit" className={styles.addButton} style={{ width: '100%', marginTop: '0.3rem', fontWeight: 700 }}>
                                                                ✓ Cadastrar Exame Externo / Imagem
                                                            </button>
                                                        </form>
                                                    )}
                                                </div>
                                            )}

                                            {/* LINHA DO TEMPO UNIFICADA DE EXAMES */}
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                                {combinedPetExams.length === 0 ? (
                                                    <p style={{ textAlign: 'center', color: 'var(--text-secondary)', padding: '1.5rem', border: '1px dashed var(--border)', borderRadius: '12px', fontSize: '0.85rem' }}>
                                                        Nenhum exame solicitado ou realizado para este pet.
                                                    </p>
                                                ) : (
                                                    combinedPetExams.map((item: any) => {
                                                        if (item.source === 'lab') {
                                                            const req = item.raw
                                                            return (
                                                                <div key={`lab-${req.id}`} style={{ padding: '1rem', background: 'var(--bg-tertiary)', borderRadius: '12px', border: '1px solid var(--border)', borderLeft: '4px solid var(--color-sky-dark, #00e4ce)' }}>
                                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                                                                        <div>
                                                                            <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', background: 'rgba(0, 228, 206, 0.15)', color: 'var(--color-sky-dark, #00e4ce)', textTransform: 'uppercase', marginBottom: '4px', display: 'inline-block' }}>
                                                                                🔬 Laboratório Interno
                                                                            </span>
                                                                            <strong style={{ fontSize: '1rem', color: 'var(--text-primary)', display: 'block' }}>🧪 {req.lab_exams?.name}</strong>
                                                                            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                                                                                Solicitado em: {safeFormatDate(req.requested_at)} • Setor: {req.lab_exams?.category || 'Geral'}
                                                                            </div>
                                                                        </div>

                                                                        <div>
                                                                            {req.status === 'completed' ? (
                                                                                <span className="badge badge-confirmed" style={{ fontSize: '0.75rem' }}>✅ Laudado</span>
                                                                            ) : (
                                                                                <span className="badge badge-pending" style={{ fontSize: '0.75rem', background: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b' }}>⏳ Aguardando Laudo</span>
                                                                            )}
                                                                        </div>
                                                                    </div>

                                                                    <div style={{ marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                                        <button
                                                                            type="button"
                                                                            className={styles.actionBtn}
                                                                            style={{ fontSize: '0.8rem', padding: '6px 14px', fontWeight: 700 }}
                                                                            onClick={() => {
                                                                                setSelectedLabRequestId(req.id)
                                                                                setSelectedLabReadOnly(req.status === 'completed')
                                                                            }}
                                                                        >
                                                                            {req.status === 'completed' ? '📄 Ver / Imprimir Laudo (PDF)' : '✏️ Preencher Resultados do Laudo'}
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            )
                                                        } else {
                                                            const exam = item.raw
                                                            return (
                                                                <div key={`ext-${exam.id}`} style={{ padding: '1rem', background: 'var(--bg-tertiary)', borderRadius: '12px', border: '1px solid var(--border)', borderLeft: '4px solid var(--color-coral)' }}>
                                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                                                                        <div>
                                                                            <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', background: 'rgba(240, 140, 152, 0.15)', color: 'var(--color-coral)', textTransform: 'uppercase', marginBottom: '4px', display: 'inline-block' }}>
                                                                                📷 Imagem / Externo
                                                                            </span>
                                                                            <strong style={{ fontSize: '1rem', color: 'var(--text-primary)', display: 'block' }}>{exam.exam_type_name}</strong>
                                                                            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                                                                                Solicitado em: {safeFormatDate(exam.exam_date)}
                                                                            </div>
                                                                        </div>
                                                                        <ExamPaymentControls 
                                                                            examId={exam.id}
                                                                            price={exam.price}
                                                                            discountPercent={exam.discount_percent}
                                                                            discountType={exam.discount_type}
                                                                            discountFixed={exam.discount_fixed}
                                                                            paymentStatus={exam.payment_status}
                                                                            paymentMethod={exam.payment_method}
                                                                            onUpdate={() => getVetExams(selectedPet!.id).then(setPetExams)}
                                                                        />
                                                                    </div>

                                                                    {/* RESULTADO / UPLOAD */}
                                                                    <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
                                                                        {exam.file_url ? (
                                                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                                                <a 
                                                                                    href={exam.file_url} 
                                                                                    target="_blank" 
                                                                                    rel="noopener noreferrer" 
                                                                                    className={styles.actionBtn}
                                                                                    style={{ fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px', textDecoration: 'none' }}
                                                                                >
                                                                                    📄 Ver Resultado (PDF/Imagem)
                                                                                </a>
                                                                                {(userRole === 'admin' || userRole === 'superadmin' || userRole === 'staff' || userRole === 'owner' || currentVet) && (
                                                                                    <button 
                                                                                        className={styles.deleteBtn} 
                                                                                        style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                                                                                        onClick={async () => {
                                                                                            if (confirm('Deseja remover o arquivo do resultado?')) {
                                                                                                const supabase = createClient()
                                                                                                await supabase.from('vet_exams').update({ file_url: null }).eq('id', exam.id)
                                                                                                getVetExams(selectedPet!.id).then(setPetExams)
                                                                                            }
                                                                                        }}
                                                                                    >Excluir</button>
                                                                                )}
                                                                            </div>
                                                                        ) : (
                                                                            (userRole === 'admin' || userRole === 'superadmin' || userRole === 'staff' || userRole === 'owner' || currentVet) && (
                                                                                <FileUpload 
                                                                                    bucket="vet-exams" 
                                                                                    label="Upload de Resultado (PDF ou Imagem)"
                                                                                    onUpload={async (url) => {
                                                                                        const supabase = createClient()
                                                                                        await supabase.from('vet_exams').update({ file_url: url }).eq('id', exam.id)
                                                                                        getVetExams(selectedPet!.id).then(setPetExams)
                                                                                    }}
                                                                                    onRemove={() => {}}
                                                                                />
                                                                            )
                                                                        )}
                                                                    </div>

                                                                    {(userRole === 'admin' || userRole === 'superadmin' || userRole === 'staff' || userRole === 'owner' || currentVet) && (
                                                                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
                                                                            <button 
                                                                                className={styles.deleteBtn} 
                                                                                style={{ padding: '4px 8px', fontSize: '0.75rem', background: 'transparent', border: 'none', color: 'var(--text-muted)' }}
                                                                                onClick={async () => {
                                                                                    if (confirm('Excluir solicitação de exame?')) {
                                                                                        await deleteVetExam(exam.id)
                                                                                        getVetExams(selectedPet!.id).then(setPetExams)
                                                                                    }
                                                                                }}
                                                                            >Remover Solicitação</button>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            )
                                                        }
                                                    })
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}


                            {/* HOSPITAL (INTERNAMENTO) */}
                            {planFeatures.includes('hospital') && (
                                <div className={styles.accordionItem}>
                                    <button type="button" onClick={() => toggleAccordion('hospital' as any)} className={styles.accordionHeader}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                            <span style={{ fontSize: '18px' }}>🏥</span>
                                            <span>Histórico de Internamento</span>
                                        </div>
                                        <span>{(accordions as any).hospital ? '−' : '+'}</span>
                                    </button>
                                    {(accordions as any).hospital && (
                                        <div className={styles.accordionContent}>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                                {hospitalHistory.length === 0 ? <p>Nenhuma internação registrada no histórico.</p> : hospitalHistory.map((adm: any) => (
                                                    <div key={adm.id} style={{ padding: '0.75rem', background: 'var(--bg-tertiary)', borderRadius: '8px', border: '1px solid var(--border)' }}>
                                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                            <div>
                                                                <strong>Entrada: {safeFormatDate(adm.admitted_at)}</strong>
                                                                <br />
                                                                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Leito: {adm.hospital_beds?.name} - {adm.hospital_beds?.hospital_wards?.name}</span>
                                                            </div>
                                                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                                                <span style={{ fontSize: '10px', fontWeight: 800, padding: '3px 8px', borderRadius: '12px', background: adm.status === 'active' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(100, 116, 139, 0.2)', color: adm.status === 'active' ? '#10B981' : '#94a3b8' }}>
                                                                    {adm.status === 'active' ? 'INTERNADO' : 'ALTA ' + (adm.discharged_at ? safeFormatDate(adm.discharged_at) : '')}
                                                                </span>
                                                                <button className={styles.actionBtn} style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem' }} onClick={async () => {
                                                                    const meds = await getAllAdmissionMedications(adm.id);
                                                                    setAdmissionMeds(meds);
                                                                    setActiveAdmission(adm);
                                                                    setShowHospitalModal(true);
                                                                }}>Prontuário</button>
                                                            </div>
                                                        </div>
                                                        <p style={{ fontSize: '0.85rem', margin: '0.25rem 0', marginTop: '10px' }}><strong>Motivo:</strong> {adm.reason}</p>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* AVALIAÇÃO */}
                            {(planFeatures.includes('creche') || planFeatures.includes('hospedagem') || planFeatures.includes('assessment')) && (
                                <div className={styles.accordionItem}>
                                <button type="button" onClick={() => toggleAccordion('assessment')} className={styles.accordionHeader}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                        <span style={{ fontSize: '18px' }}>🐾</span>
                                        <span>Avaliação Comportamental</span>
                                        {petAssessment && <span style={{ fontSize: '0.75rem', background: 'var(--success)', color: 'white', padding: '1px 6px', borderRadius: '4px' }}>FEITA</span>}
                                    </div>
                                    <span>{accordions.assessment ? '−' : '+'}</span>
                                </button>
                                {accordions.assessment && (
                                    <div className={styles.accordionContent}>
                                        <PetAssessmentForm
                                            petId={selectedPet!.id}
                                            existingData={petAssessment}
                                            onSuccess={() => {
                                                getPetAssessment(selectedPet!.id).then(setPetAssessment)
                                                alert('Avaliação salva com sucesso!')
                                            }}
                                        />
                                    </div>
                                )}
                            </div>
                            )}

                            {/* BANHO E TOSA */}
                            {planFeatures.includes('banho_tosa') && (
                                <div className={styles.accordionItem}>
                                    <button type="button" onClick={() => toggleAccordion('grooming' as any)} className={styles.accordionHeader}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                            <span style={{ fontSize: '18px' }}>🛁</span>
                                            <span>Histórico de Banho e Tosa</span>
                                        </div>
                                        <span>{(accordions as any).grooming ? '−' : '+'}</span>
                                    </button>
                                    {(accordions as any).grooming && (
                                        <div className={styles.accordionContent}>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                                {groomingHistory.length === 0 ? <p>Nenhum serviço de banho e tosa registrado.</p> : groomingHistory.map((appt: any) => (
                                                    <div key={appt.id} style={{ padding: '0.75rem', background: 'var(--bg-tertiary)', borderRadius: '8px', border: '1px solid var(--border)' }}>
                                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                            <strong>{new Date(appt.scheduled_at).toLocaleDateString()}</strong>
                                                            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: appt.status === 'done' ? '#10B981' : '#f59e0b' }}>
                                                                {appt.status === 'done' ? 'CONCLUÍDO' : appt.status.toUpperCase()}
                                                            </span>
                                                        </div>
                                                        <p style={{ fontSize: '0.85rem', margin: '0.25rem 0' }}>{appt.services?.name}</p>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* PACOTES */}
                            {planFeatures.includes('pacotes') && (
                                <div className={styles.accordionItem}>
                                    <button type="button" onClick={() => toggleAccordion('packages')} className={styles.accordionHeader}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                            <span style={{ fontSize: '18px' }}>📦</span>
                                            <span>Pacotes do Pet</span>
                                        </div>
                                        <span>{accordions.packages ? '−' : '+'}</span>
                                    </button>
                                    {accordions.packages && (
                                        <div className={styles.accordionContent}>
                                            <div style={{ marginBottom: '1rem', padding: '1rem', background: 'var(--bg-tertiary)', borderRadius: '8px' }}>
                                                <h4>Ativar Novo Pacote</h4>
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '0.75rem' }}>
                                                    <select className={styles.select} value={selectedPackageId} onChange={e => setSelectedPackageId(e.target.value)}>
                                                        <option value="">Selecione um pacote...</option>
                                                        {availablePackages.map((p: any) => (
                                                            <option key={p.id} value={p.id}>
                                                                {p.name} - R$ {p.total_price.toFixed(2)}{p.validity_type === 'weekly' ? ` (${p.validity_weeks === 4 ? 'Mensal' : p.validity_weeks === 1 ? 'Semanal' : p.validity_weeks + ' sem'})` : ''}
                                                            </option>
                                                        ))}
                                                    </select>
                                                    {selectedPackageId && (() => {
                                                        const selectedPkg = availablePackages.find((p: any) => p.id === selectedPackageId)
                                                        if (selectedPkg) {
                                                            return (
                                                                <div style={{ background: 'var(--bg-secondary)', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--border)' }}>
                                                                    <p style={{ margin: '0 0 1rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                                                                        📆 <strong>Agendamento por Serviço</strong> — Selecione os dias e horários para os serviços que deseja deixar fixos. O que ficar em branco será gerado como crédito pendente para uso livre.
                                                                    </p>
                                                                    
                                                                    {selectedPkg.package_items?.map((item: any) => {
                                                                        const schedules = (selectedPet as any)?._pkgSchedules || {}
                                                                        const svcSchedule = schedules[item.service_id] || { days: [], time: '' }
                                                                        
                                                                        return (
                                                                            <div key={item.service_id} style={{ marginBottom: '1rem', paddingBottom: '1rem', borderBottom: '1px dashed var(--border)' }}>
                                                                                <div style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: '0.5rem', color: 'var(--text-primary)' }}>
                                                                                    {item.quantity}x {item.services?.name || 'Serviço'}
                                                                                </div>
                                                                                
                                                                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.5rem' }}>
                                                                                    {['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map((day, idx) => {
                                                                                        const isChecked = svcSchedule.days.includes(idx)
                                                                                        return (
                                                                                            <button
                                                                                                key={idx}
                                                                                                type="button"
                                                                                                onClick={() => {
                                                                                                    const currentDays: number[] = svcSchedule.days
                                                                                                    const updatedDays = isChecked
                                                                                                        ? currentDays.filter(d => d !== idx)
                                                                                                        : [...currentDays, idx].sort()
                                                                                                        
                                                                                                    setSelectedPet((prev: any) => prev ? {
                                                                                                        ...prev,
                                                                                                        _pkgSchedules: {
                                                                                                            ...schedules,
                                                                                                            [item.service_id]: { ...svcSchedule, days: updatedDays }
                                                                                                        }
                                                                                                    } : prev)
                                                                                                }}
                                                                                                style={{
                                                                                                    padding: '0.3rem 0.6rem',
                                                                                                    borderRadius: '20px',
                                                                                                    border: '1.5px solid',
                                                                                                    borderColor: isChecked ? 'var(--primary)' : 'var(--border)',
                                                                                                    background: isChecked ? 'var(--primary)' : 'transparent',
                                                                                                    color: isChecked ? '#fff' : 'var(--text-secondary)',
                                                                                                    fontWeight: isChecked ? 700 : 400,
                                                                                                    fontSize: '0.75rem',
                                                                                                    cursor: 'pointer',
                                                                                                    transition: 'all 0.15s'
                                                                                                }}
                                                                                            >
                                                                                                {day}
                                                                                            </button>
                                                                                        )
                                                                                    })}
                                                                                </div>
                                                                                <div>
                                                                                    <label style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Horário Fixo (opcional)</label>
                                                                                    <input
                                                                                        type="time"
                                                                                        className={styles.input}
                                                                                        value={svcSchedule.time}
                                                                                        onChange={e => {
                                                                                            const val = e.target.value
                                                                                            setSelectedPet((prev: any) => prev ? {
                                                                                                ...prev,
                                                                                                _pkgSchedules: {
                                                                                                    ...schedules,
                                                                                                    [item.service_id]: { ...svcSchedule, time: val }
                                                                                                }
                                                                                            } : prev)
                                                                                        }}
                                                                                        style={{ fontSize: '0.8rem', width: '130px', padding: '0.3rem' }}
                                                                                    />
                                                                                </div>
                                                                            </div>
                                                                        )
                                                                    })}
                                                                </div>
                                                            )
                                                        }
                                                        return null
                                                    })()}

                                                    <button
                                                        className={styles.addButton}
                                                        disabled={!selectedPackageId || isSelling}
                                                        onClick={async () => {
                                                            if (!selectedPet || !selectedPackageId) return
                                                            setIsSelling(true)
                                                            const pkg = availablePackages.find((p: any) => p.id === selectedPackageId)
                                                            
                                                            // Construct credit schedules per service
                                                            const schedules = (selectedPet as any)?._pkgSchedules || {}
                                                            const creditSchedules = Object.keys(schedules).map(serviceId => ({
                                                                service_id: serviceId,
                                                                preferred_days_of_week: schedules[serviceId].days.length > 0 ? schedules[serviceId].days : null,
                                                                preferred_time: schedules[serviceId].time || null
                                                            }))
                                                            
                                                            const res = await sellPackageToPet(
                                                                selectedPet.id, 
                                                                selectedPackageId, 
                                                                pkg.total_price, 
                                                                'pix', 
                                                                null, // Global days unused now
                                                                null, // Global time unused now
                                                                creditSchedules.length > 0 ? creditSchedules : null
                                                            )
                                                            if (res.success) {
                                                                alert(res.message)
                                                                getPetPackagesWithUsage(selectedPet.id).then(setPetPackages)
                                                                setSelectedPackageId('')
                                                                setSelectedPet((prev: any) => prev ? { ...prev, _pkgSchedules: {} } : prev)
                                                            } else alert(res.message)
                                                            setIsSelling(false)
                                                        }}
                                                    >
                                                        {isSelling ? '...' : '✓ Ativar Pacote'}
                                                    </button>
                                                </div>
                                            </div>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                                {petPackages.length === 0 ? <p>Nenhum pacote ativo.</p> : petPackages.map((pkg: any, idx: number) => (
                                                    <div key={idx} style={{ padding: '1rem', background: 'var(--bg-secondary)', borderRadius: '12px', border: '1px solid var(--border)' }}>
                                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                                            <div>
                                                                <div style={{ fontWeight: 700, fontSize: '1rem' }}>📦 {pkg.package_name}</div>
                                                                <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{pkg.service_name}</div>
                                                                <div style={{ marginTop: '0.5rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                                    <span style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-primary)' }}>R$ {Number(pkg.total_price || 0).toFixed(2)}</span>
                                                                    <span style={{ fontSize: '0.75rem', fontWeight: 600, padding: '2px 6px', borderRadius: '4px', background: pkg.payment_status === 'paid' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(245, 158, 11, 0.1)', color: pkg.payment_status === 'paid' ? '#10b981' : '#f59e0b' }}>
                                                                        {pkg.payment_status === 'paid' ? '✓ Pago' : '⏳ Pendente'}
                                                                    </span>
                                                                    {pkg.payment_status !== 'paid' && (
                                                                        <button 
                                                                            type="button" 
                                                                            onClick={() => {
                                                                                setSelectedPackageToPay(pkg)
                                                                                setShowPackagePaymentModal(true)
                                                                            }}
                                                                            style={{ background: 'var(--primary)', color: 'white', border: 'none', borderRadius: '4px', padding: '2px 8px', fontSize: '0.75rem', cursor: 'pointer', fontWeight: 600 }}
                                                                        >
                                                                            Pagar Agora
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            </div>
                                                            <div style={{ textAlign: 'right' }}>
                                                                <div style={{ color: pkg.remaining_qty > 0 ? '#10B981' : '#EF4444', fontWeight: 800, fontSize: '0.9rem' }}>
                                                                    {pkg.remaining_qty} / {pkg.total_qty}
                                                                </div>
                                                                <button 
                                                                    className={styles.deleteBtn} 
                                                                    style={{ padding: '4px 8px', fontSize: '0.7rem', marginTop: '8px', opacity: 0.6 }}
                                                                    onClick={async () => {
                                                                        if (confirm('Deseja realmente CANCELAR este pacote? Os créditos restantes serão desativados.')) {
                                                                            const res = await cancelCustomerPackage(pkg.customer_package_id)
                                                                            if (res.success) {
                                                                                alert(res.message)
                                                                                getPetPackagesWithUsage(selectedPet!.id).then(setPetPackages)
                                                                            } else alert(res.message)
                                                                        }
                                                                    }}
                                                                >
                                                                    Cancelar Pacote
                                                                </button>
                                                            </div>
                                                        </div>

                                                        {pkg.validity_type === 'weekly' && (
                                                            <div style={{ fontSize: '0.8rem', color: '#a78bfa', marginTop: '0.5rem', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                                                <span>{pkg.validity_weeks === 4 ? '📅 Renovação Mensal' : pkg.validity_weeks === 1 ? '📆 Renovação Semanal' : `📆 Renovação a cada ${pkg.validity_weeks} semanas`}</span>
                                                                {/* Mostrar dias preferidos (array ou singular) */}
                                                                {(() => {
                                                                    const days = pkg.preferred_days_of_week || (pkg.preferred_day_of_week !== null && pkg.preferred_day_of_week !== undefined ? [pkg.preferred_day_of_week] : null)
                                                                    if (!days || days.length === 0) return null
                                                                    const dayNames = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb']
                                                                    return (
                                                                        <span style={{ fontWeight: 700 }}>
                                                                            • {days.map((d: number) => dayNames[d]).join(', ')} {pkg.preferred_time && `às ${pkg.preferred_time}`}
                                                                        </span>
                                                                    )
                                                                })()}
                                                            </div>
                                                        )}

                                                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                                                            {pkg.period_start && pkg.period_end && (
                                                                <span>Válido até: {new Date(pkg.period_end + 'T12:00:00').toLocaleDateString('pt-BR')}</span>
                                                            )}
                                                        </div>

                                                        {/* Sessões do período */}
                                                        {pkg.sessions && pkg.sessions.length > 0 && (
                                                            <div style={{ marginTop: '1rem', background: 'rgba(0,0,0,0.1)', padding: '0.75rem', borderRadius: '8px' }}>
                                                                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.6rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                                                    Agenda do Período
                                                                </div>
                                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                                                    {pkg.sessions.map((s: any) => (
                                                                        <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem', padding: '6px', background: 'var(--bg-tertiary)', borderRadius: '6px' }}>
                                                                            <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                                                <span style={{ fontWeight: 600 }}>
                                                                                    {s.scheduled_at 
                                                                                        ? new Date(s.scheduled_at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
                                                                                        : '⏳ Data não definida'}
                                                                                </span>
                                                                                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{s.services?.name}</span>
                                                                            </div>
                                                                            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                                                                                <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', background: s.status === 'done' ? 'rgba(16,185,129,0.2)' : s.status === 'missed' ? 'rgba(239,68,68,0.2)' : 'rgba(245,158,11,0.2)', color: s.status === 'done' ? '#10b981' : s.status === 'missed' ? '#ef4444' : '#f59e0b' }}>
                                                                                    {s.status === 'done' ? 'REALIZADO' : s.status === 'missed' ? 'FALTOU' : 'PENDENTE'}
                                                                                </span>
                                                                                {s.status !== 'done' && (
                                                                                    <button 
                                                                                        className={styles.actionBtn}
                                                                                        style={{ fontSize: '0.7rem', padding: '4px 8px' }}
                                                                                        onClick={async () => {
                                                                                            const dateStr = prompt('Digite a nova data e hora (Ex: 25/03/2026 14:00)', s.scheduled_at ? new Date(s.scheduled_at).toLocaleString('pt-BR').slice(0, 16) : '')
                                                                                            if (!dateStr) return
                                                                                            
                                                                                            // Parse pt-BR date
                                                                                            const [d, m, y, h, min] = dateStr.match(/\d+/g) || []
                                                                                            if (!d || !m || !y || !h || !min) return alert('Formato inválido. Use DD/MM/AAAA HH:MM')
                                                                                            
                                                                                            const isoDate = `${y}-${m}-${d}T${h}:${min}:00`
                                                                                            const res = await reschedulePackageSession(s.id, isoDate, true, selectedPet!.id, pkg.org_id, s.service_id)
                                                                                            if (res.success) {
                                                                                                alert(res.message)
                                                                                                getPetPackagesWithUsage(selectedPet!.id).then(setPetPackages)
                                                                                            } else alert(res.message)
                                                                                        }}
                                                                                    >
                                                                                        Reagendar
                                                                                    </button>
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* MENSALIDADES */}
                            {planFeatures.includes('mensalidades') && (
                                <div className={styles.accordionItem}>
                                    <button type="button" onClick={() => toggleAccordion('subscriptions' as any)} className={styles.accordionHeader}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                            <span style={{ fontSize: '18px' }}>🔄</span>
                                            <span>Mensalidades</span>
                                            {petSubscriptions.filter((s: any) => s.is_active).length > 0 && (
                                                <span style={{ background: 'rgba(59,130,246,0.15)', color: '#3b82f6', fontSize: '0.7rem', fontWeight: 700, padding: '2px 6px', borderRadius: '8px' }}>
                                                    {petSubscriptions.filter((s: any) => s.is_active).length} ativa(s)
                                                </span>
                                            )}
                                        </div>
                                        <span>{(accordions as any).subscriptions ? '−' : '+'}</span>
                                    </button>
                                    {(accordions as any).subscriptions && (
                                        <div className={styles.accordionContent}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                                                <h4 style={{ margin: 0 }}>Planos de Mensalidade Ativos</h4>
                                                <button
                                                    className={styles.submitButton}
                                                    style={{ fontSize: '0.75rem', padding: '4px 12px' }}
                                                    onClick={() => {
                                                        setSubSelectedDays([])
                                                        setSubSelectedTime('09:00')
                                                        setSubSelectedPlanId('')
                                                        setShowSubscribeModal(true)
                                                    }}
                                                >
                                                    + Contratar Mensalidade
                                                </button>
                                            </div>

                                            {petSubscriptions.length === 0 ? (
                                                <p style={{ textAlign: 'center', color: '#64748b', fontSize: '0.875rem', padding: '1rem' }}>
                                                    Nenhuma mensalidade ativa para este pet.
                                                </p>
                                            ) : (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                                    {petSubscriptions.map((sub: any) => {
                                                        const plan = sub.service_packages
                                                        const days = (sub.preferred_days_of_week || []).map((d: number) => ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'][d]).join(', ')
                                                        const sessions = (sub.package_sessions || []).filter((s: any) => s.status !== 'cancelled')
                                                        const nextRenewal = sub.next_renewal_date ? new Date(sub.next_renewal_date + 'T12:00:00') : null
                                                        
                                                        return (
                                                            <div key={sub.id} style={{ background: 'var(--bg-tertiary)', padding: '16px', borderRadius: 'var(--radius-lg)', border: `1px solid ${sub.is_active ? 'var(--border)' : 'rgba(239,68,68,0.3)'}`, position: 'relative' }}>
                                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                                                    <div style={{ flex: 1 }}>
                                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                                            <div style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--text-primary)' }}>🔄 {plan?.name}</div>
                                                                            {!sub.is_active && <span style={{ fontSize: '0.7rem', background: '#fee2e2', color: '#ef4444', padding: '2px 6px', borderRadius: '4px', fontWeight: 600 }}>INATIVO</span>}
                                                                            {sub.paused && <span style={{ fontSize: '0.7rem', background: '#fef3c7', color: '#d97706', padding: '2px 6px', borderRadius: '4px', fontWeight: 600 }}>PAUSADO</span>}
                                                                        </div>
                                                                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                                            <Calendar size={14} /> {days && `${days}`}{sub.preferred_time && ` às ${sub.preferred_time.substring(0,5)}`}
                                                                        </div>
                                                                        
                                                                        <div style={{ fontSize: '0.82rem', color: '#f59e0b', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                                            <CreditCard size={14} /> R$ {Number(sub.total_price || (sub as any).service_packages?.total_price || 0).toFixed(2).replace('.', ',')} 
                                                                            <span style={{ color: 'var(--text-tertiary)', fontSize: '0.75rem' }}>• Próximo vencimento: {safeFormatDate(sub.due_date)}</span>
                                                                        </div>

                                                                        <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                                                                            <button 
                                                                                onClick={() => setShowSubSessionsId(sub.id)}
                                                                                className={styles.actionBtn}
                                                                                style={{ fontSize: '0.7rem', padding: '4px 8px' }}
                                                                            >
                                                                                📋 Sessões
                                                                            </button>
                                                                            <button 
                                                                                onClick={() => setShowSubPaymentId(sub.id)}
                                                                                className={styles.actionBtn}
                                                                                style={{ fontSize: '0.7rem', padding: '4px 8px' }}
                                                                            >
                                                                                💳 Pagar
                                                                            </button>
                                                                            <button 
                                                                                onClick={async () => {
                                                                                    setEditingSubId(sub.id)
                                                                                    const { data: creditsData } = await supabase
                                                                                        .from('package_credits')
                                                                                        .select('service_id, preferred_days_of_week, preferred_time')
                                                                                        .eq('customer_package_id', sub.id)
                                                                                    
                                                                                    const initialSchedules: Record<string, { days: number[], time: string }> = {}
                                                                                    const plan = sub.service_packages as any
                                                                                    if (plan?.package_items && plan.package_items.length > 0) {
                                                                                        plan.package_items.forEach((item: any) => {
                                                                                            const cred = creditsData?.find((c: any) => c.service_id === item.service_id)
                                                                                            initialSchedules[item.service_id] = {
                                                                                                days: cred?.preferred_days_of_week || sub.preferred_days_of_week || [],
                                                                                                time: cred?.preferred_time?.substring(0,5) || sub.preferred_time?.substring(0,5) || '09:00'
                                                                                            }
                                                                                        })
                                                                                    } else if (creditsData && creditsData.length > 0) {
                                                                                        creditsData.forEach((item: any) => {
                                                                                            initialSchedules[item.service_id] = {
                                                                                                days: item.preferred_days_of_week || sub.preferred_days_of_week || [],
                                                                                                time: item.preferred_time?.substring(0,5) || sub.preferred_time?.substring(0,5) || '09:00'
                                                                                            }
                                                                                        })
                                                                                    }
                                                                                    setSubSchedules(initialSchedules)
                                                                                    setEditSubUpdateFutureSessions(true)
                                                                                }}
                                                                                className={styles.actionBtn}
                                                                                style={{ fontSize: '0.7rem', padding: '4px 8px' }}
                                                                            >
                                                                                ⚙️ Ajustar
                                                                            </button>
                                                                        </div>
                                                                    </div>
                                                                    
                                                                    {sub.is_active && (
                                                                        <button
                                                                            onClick={async () => {
                                                                                if (!confirm('Cancelar esta mensalidade?')) return
                                                                                const res = await cancelSubAction(sub.id)
                                                                                if (res.success) {
                                                                                    getPetSubscriptions(selectedPet!.id).then(setPetSubscriptions)
                                                                                    alert(res.message)
                                                                                } else alert(res.message)
                                                                            }}
                                                                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ef4444', fontSize: '0.75rem', fontWeight: 600, padding: '4px' }}
                                                                            title="Cancelar Mensalidade"
                                                                        >
                                                                            ✕
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        )
                                                    })}

                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* CRECHE */}
                            {planFeatures.includes('creche') && (
                                <div className={styles.accordionItem}>
                                    <button type="button" onClick={() => toggleAccordion('creche')} className={styles.accordionHeader}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                            <span style={{ fontSize: '18px' }}>🎾</span>
                                            <span>Histórico de Creche</span>
                                        </div>
                                        <span>{accordions.creche ? '−' : '+'}</span>
                                    </button>
                                    {accordions.creche && (
                                        <div className={styles.accordionContent}>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                                {crecheHistory.length === 0 ? <p>Nenhuma visita técnica registrada.</p> : crecheHistory.map((h: any) => (
                                                    <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.5rem', background: 'var(--bg-tertiary)', borderRadius: '4px' }}>
                                                        <span>{safeFormatDate(h.scheduled_at)}</span>
                                                        <span style={{ fontWeight: 600 }}>{h.status}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* HOTEL */}
                            {planFeatures.includes('hospedagem') && (
                                <div className={styles.accordionItem}>
                                    <button type="button" onClick={() => toggleAccordion('hotel')} className={styles.accordionHeader}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                            <span style={{ fontSize: '18px' }}>🏨</span>
                                            <span>Histórico de Hospedagem</span>
                                        </div>
                                        <span>{accordions.hotel ? '−' : '+'}</span>
                                    </button>
                                    {accordions.hotel && (
                                        <div className={styles.accordionContent}>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                                {hotelHistory.length === 0 ? <p>Nenhuma hospedagem registrada.</p> : hotelHistory.map((h: any) => (
                                                    <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.5rem', background: 'var(--bg-tertiary)', borderRadius: '4px' }}>
                                                        <span>{safeFormatDate(h.scheduled_at)}</span>
                                                        <span style={{ fontWeight: 600 }}>{h.status}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* ALERTAS VETERINÁRIOS */}
                            {(planFeatures.includes('clinica_vet') || planFeatures.includes('banho_tosa')) && (
                                <div className={styles.accordionItem}>
                                <button type="button" onClick={() => toggleAccordion('vetAlerts' as any)} className={styles.accordionHeader}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                        <span style={{ fontSize: '18px' }}>⚠️</span>
                                        <span>Alertas Veterinários</span>
                                    </div>
                                    <span>{accordions.vetAlerts ? '−' : '+'}</span>
                                </button>
                                {accordions.vetAlerts && (
                                    <div className={styles.accordionContent}>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                            {vetAlertsForPet.length === 0 ? <p>Nenhum alerta registrado.</p> : vetAlertsForPet.map((alert: any) => (
                                                <div key={alert.id} style={{ padding: '0.75rem', borderRadius: '8px', background: 'var(--bg-tertiary)', borderLeft: `6px solid ${alert.status === 'pending' ? '#EF4444' : '#10B981'}` }}>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                                                        <div style={{ fontWeight: 800, color: alert.status === 'pending' ? '#EF4444' : '#10B981', fontSize: '0.9rem' }}>
                                                            {alert.status === 'pending' ? '⚠️ AGUARDANDO VETERINÁRIO' : alert.status === 'scheduled' ? '📅 EM ATENDIMENTO' : '✅ LIDO'}
                                                        </div>
                                                    </div>
                                                    <div style={{ fontSize: '0.9rem', marginBottom: '0.5rem' }}>{alert.observation}</div>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                                                        <div>{safeFormatDateTime(alert.created_at)}</div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                            )}

                            {/* PETSHOP */}
                            {planFeatures.includes('petshop') && (
                                <div className={styles.accordionItem}>
                                    <button type="button" onClick={() => toggleAccordion('petshop')} className={styles.accordionHeader}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                            <span style={{ fontSize: '18px' }}>🛍️</span>
                                            <span>Histórico de Compras (Petshop)</span>
                                        </div>
                                        <span>{accordions.petshop ? '−' : '+'}</span>
                                    </button>
                                    {accordions.petshop && (
                                        <div className={styles.accordionContent}>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                                {petshopHistory.length === 0 ? <p>Nenhuma compra registrada.</p> : petshopHistory.map((sale: any) => (
                                                    <div key={sale.id} style={{ padding: '0.75rem', borderRadius: '8px', background: 'var(--bg-tertiary)', borderLeft: `4px solid ${sale.payment_status === 'paid' ? '#10B981' : '#EF4444'}` }}>
                                                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                                                            <div style={{ fontWeight: 600 }}>Venda #{sale.id.slice(0, 8)}</div>
                                                            <div style={{ fontWeight: 600 }}>R$ {sale.total_amount.toFixed(2)}</div>
                                                        </div>
                                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                                                            <div>{safeFormatDate(sale.created_at)} • {sale.payment_status === 'paid' ? 'Pago' : 'Pendente'}</div>
                                                            {sale.payment_status === 'pending' && (
                                                                <button className={styles.actionBtn} onClick={async () => {
                                                                    const method = prompt('Qual a forma de pagamento? (pix, cash, credit, debit)', 'pix')
                                                                    if (method) {
                                                                        const res = await payPetshopSale(sale.id, method)
                                                                        if (res.success) {
                                                                            alert(res.message)
                                                                            getPetshopHistory(selectedPet!.id).then(r => setPetshopHistory(r.data || []))
                                                                        } else alert(res.message)
                                                                    }
                                                                }}>💵 Pagar</button>
                                                            )}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </>
                    )}

                            {!selectedPet && (
                                <div style={{ 
                                    margin: '1.5rem 0', 
                                    padding: '1.5rem', 
                                    background: 'rgba(59, 130, 246, 0.05)', 
                                    borderRadius: '16px', 
                                    border: '1px dashed rgba(59, 130, 246, 0.3)',
                                    textAlign: 'center'
                                }}>
                                    <span style={{ fontSize: '24px', display: 'block', marginBottom: '8px' }}>💡</span>
                                    <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: '1.5' }}>
                                        Após cadastrar o pet acima, você poderá gerenciar a <strong>Carteira de Vacinação, Ficha Médica, Pacotes, Mensalidades</strong> e outros serviços.
                                    </p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}


            {showHospitalModal && activeAdmission && (
                <InternmentRecordModal
                    admission={activeAdmission}
                    onClose={() => setShowHospitalModal(false)}
                    onSuccess={() => {
                        if (selectedPet) getPetAdmissionsHistory(selectedPet.id).then(setHospitalHistory)
                    }}
                />
            )}
            {showConsultationModal && activeConsultation && (
                                <ConsultationModal
                                    consultation={activeConsultation}
                                    readOnly={isReadOnly}
                                    onClose={() => {
                                        setShowConsultationModal(false);
                                        if (selectedPet) getVetConsultations(selectedPet.id).then(setVetConsultations);
                                    }}
                                />
                            )}
                            {showPrescriptionModal && selectedPet && (
                                <PrescriptionModal
                                    pet={selectedPet}
                                    onClose={() => setShowPrescriptionModal(false)}
                                    onSave={() => {
                                        if (selectedPet) {
                                            getPrescriptionsByPet(selectedPet.id).then(res => {
                                                if (res.success) setPrescriptions(res.data)
                                            })
                                        }
                                    }}
                                />
                            )}
            {showPackagePaymentModal && selectedPackageToPay && (
                <FinanceiroPaymentModal
                    recordId={selectedPackageToPay.customer_package_id}
                    tableName="customer_packages"
                    title={`Pacote ${selectedPackageToPay.package_name}`}
                    baseAmount={selectedPackageToPay.total_price || 0}
                    onClose={() => {
                        setShowPackagePaymentModal(false)
                        setSelectedPackageToPay(null)
                    }}
                    onSuccess={() => {
                        setShowPackagePaymentModal(false)
                        setSelectedPackageToPay(null)
                        alert('Pagamento do pacote realizado com sucesso!')
                        if (selectedPet) {
                            getPetPackagesWithUsage(selectedPet.id).then(setPetPackages)
                        }
                    }}
                />
            )}
            {/* MODAL: Contratar Mensalidade */}
            {showSubscribeModal && selectedPet && (
                <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: '1rem' }}>
                    <div style={{ background: 'var(--bg-primary)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '20px', padding: '2rem', width: '100%', maxWidth: '520px', maxHeight: '90vh', overflowY: 'auto' }}>
                        <h3 style={{ margin: '0 0 1.5rem 0', fontSize: '1.2rem', fontWeight: 700 }}>🔄 Contratar Mensalidade — {selectedPet.name}</h3>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                            <div className={styles.formGroup}>
                                <label>Plano de Mensalidade *</label>
                                <select className={styles.input} value={subSelectedPlanId} onChange={e => {
                                    const planId = e.target.value
                                    setSubSelectedPlanId(planId)
                                    const plan = subscriptionPlans.find((p: any) => p.id === planId)
                                    
                                    // Inicializa os agendamentos individuais para cada serviço do plano
                                    const initialSchedules: Record<string, { days: number[], time: string }> = {}
                                    if (plan?.package_items) {
                                        plan.package_items.forEach((item: any) => {
                                            initialSchedules[item.service_id] = { days: [], time: '09:00' }
                                        })
                                    }
                                    setSubSchedules(initialSchedules)
                                }}>
                                    <option value="">Selecione um plano</option>
                                    {subscriptionPlans.map((p: any) => (
                                        <option key={p.id} value={p.id}>{p.name} — R$ {Number(p.total_price).toFixed(2).replace('.', ',')}/mês</option>
                                    ))}
                                </select>
                            </div>

                            {/* Agendamento Individual por Serviço na Mensalidade */}
                            {(() => {
                                const plan = subscriptionPlans.find((p: any) => p.id === subSelectedPlanId)
                                if (plan && plan.package_items && plan.package_items.length > 0) {
                                    return (
                                        <div style={{ background: 'var(--bg-tertiary)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '4px' }}>
                                            <div style={{ fontSize: '0.82rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-secondary)' }}>🗓️ Agendamento Individual por Serviço</div>
                                            {plan.package_items.map((item: any) => {
                                                const svcSchedule = subSchedules[item.service_id] || { days: [], time: '09:00' }
                                                const svcName = item.services?.name || 'Serviço'
                                                
                                                return (
                                                    <div key={item.service_id} style={{ display: 'flex', flexDirection: 'column', gap: '6px', paddingBottom: '10px', borderBottom: '1px dashed var(--border)' }}>
                                                        <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                                                            {svcName} ({item.quantity || 1}x no mês)
                                                        </div>
                                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                                                             {['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map((day, idx) => {
                                                                 const isChecked = svcSchedule.days.includes(idx)
                                                                 return (
                                                                     <button
                                                                         key={idx}
                                                                         type="button"
                                                                         onClick={() => {
                                                                             const updatedDays = isChecked 
                                                                                 ? svcSchedule.days.filter(d => d !== idx)
                                                                                 : [...svcSchedule.days, idx].sort()
                                                                             setSubSchedules(prev => ({
                                                                                 ...prev,
                                                                                 [item.service_id]: { ...svcSchedule, days: updatedDays }
                                                                             }))
                                                                         }}
                                                                         style={{
                                                                             padding: '4px 8px',
                                                                             borderRadius: '20px',
                                                                             border: '1.5px solid',
                                                                             borderColor: isChecked ? 'var(--primary)' : 'var(--border)',
                                                                             background: isChecked ? 'var(--primary)' : 'transparent',
                                                                             color: isChecked ? '#fff' : 'var(--text-secondary)',
                                                                             fontWeight: isChecked ? 700 : 400,
                                                                             fontSize: '0.7rem',
                                                                             cursor: 'pointer',
                                                                             transition: 'all 0.15s'
                                                                         }}
                                                                     >
                                                                         {day}
                                                                     </button>
                                                                 )
                                                             })}
                                                        </div>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '2px' }}>
                                                             <label style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>Horário Fixo:</label>
                                                             <input
                                                                 type="time"
                                                                 className={styles.input}
                                                                 value={svcSchedule.time}
                                                                 onChange={e => {
                                                                     const val = e.target.value
                                                                     setSubSchedules(prev => ({
                                                                         ...prev,
                                                                         [item.service_id]: { ...svcSchedule, time: val }
                                                                     }))
                                                                 }}
                                                                 style={{ fontSize: '0.75rem', width: '100px', padding: '2px 4px', height: '28px' }}
                                                             />
                                                        </div>
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    )
                                }
                                return null
                            })()}
                        </div>
                        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '1.5rem', paddingTop: '1.25rem', borderTop: '1px solid var(--border)' }}>
                            <button type="button" onClick={() => setShowSubscribeModal(false)} style={{ padding: '0.6rem 1.25rem', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', cursor: 'pointer', fontWeight: 600 }}>Cancelar</button>
                            <button type="button"
                                disabled={!subSelectedPlanId || isSubscribing}
                                onClick={async () => {
                                    if (!subSelectedPlanId) return alert('Selecione um plano.')
                                    
                                    // Constrói creditSchedules para enviar
                                    const creditSchedules = Object.keys(subSchedules).map(serviceId => ({
                                        service_id: serviceId,
                                        preferred_days_of_week: subSchedules[serviceId].days.length > 0 ? subSchedules[serviceId].days : null,
                                        preferred_time: subSchedules[serviceId].time || null
                                    }))

                                    setIsSubscribing(true)
                                    const res = await subscribePetToMensalidade(
                                        selectedPet.id,
                                        subSelectedPlanId,
                                        null,
                                        null,
                                        creditSchedules.length > 0 ? creditSchedules : null
                                    )
                                    setIsSubscribing(false)
                                    if (res.success) { 
                                        setShowSubscribeModal(false)
                                        getPetSubscriptions(selectedPet.id).then(setPetSubscriptions)
                                        alert(res.message) 
                                    }
                                    else alert(res.message)
                                }}
                                style={{ padding: '0.6rem 1.5rem', borderRadius: '10px', border: 'none', background: 'var(--gradient-primary)', color: 'white', cursor: 'pointer', fontWeight: 700, fontSize: '0.95rem', opacity: (!subSelectedPlanId || isSubscribing) ? 0.5 : 1 }}
                            >{isSubscribing ? '⏳ Agendando...' : '✅ Confirmar Mensalidade'}</button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL DE SESSÕES DE MENSALIDADE */}
            {showSubSessionsId && (() => {
                const sub = petSubscriptions.find((s: any) => s.id === showSubSessionsId)
                if (!sub) return null
                const sessions = (sub.package_sessions || []).filter((s: any) => s.status !== 'cancelled')
                return (
                    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', background: 'rgba(0,0,0,0.5)' }} onClick={() => setShowSubSessionsId(null)}>
                        <div style={{ background: 'var(--bg-primary)', padding: '24px', borderRadius: '12px', width: '100%', maxWidth: '400px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }} onClick={e => e.stopPropagation()}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '16px' }}>
                                <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Sessões do Mês</h3>
                                <button onClick={() => setShowSubSessionsId(null)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#64748b' }}><X size={20} /></button>
                            </div>
                            <div style={{ maxHeight: '300px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                {sessions.length === 0 ? <p style={{ textAlign: 'center', color: '#64748b', fontSize: '0.9rem' }}>Nenhuma sessão gerada.</p> : sessions.map((s: any) => (
                                    <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px', background: 'var(--bg-tertiary)', borderRadius: '8px', alignItems: 'center' }}>
                                        <div>
                                            <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{safeFormatDate(s.scheduled_at)}</div>
                                            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{safeFormatDateTime(s.scheduled_at).split(' ')[1] || ''}</div>
                                        </div>
                                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                            <div style={{ fontSize: '0.7rem', fontWeight: 700, padding: '2px 8px', borderRadius: '12px', background: s.status === 'completed' ? '#dcfce7' : '#fef3c7', color: s.status === 'completed' ? '#166534' : '#92400e' }}>
                                                {s.status === 'scheduled' ? 'AGENDADO' : s.status === 'completed' ? 'CONCLUÍDO' : s.status.toUpperCase()}
                                            </div>
                                            {s.status !== 'completed' && (
                                                <button 
                                                    className={styles.actionBtn}
                                                    style={{ fontSize: '0.65rem', padding: '2px 6px' }}
                                                    onClick={() => {
                                                        setReschedulingSession(s)
                                                        setRescheduleDateTime(s.scheduled_at ? new Date(s.scheduled_at).toISOString().substring(0, 16) : '')
                                                    }}
                                                >
                                                    Reagendar
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                )
            })()}

            {/* MODAL DE PAGAMENTO DE MENSALIDADE */}
            {showSubPaymentId && (() => {
                const sub = petSubscriptions.find((s: any) => s.id === showSubPaymentId)
                if (!sub) return null
                return (
                    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', background: 'rgba(0,0,0,0.5)' }} onClick={() => setShowSubPaymentId(null)}>
                        <div style={{ background: 'var(--bg-primary)', padding: '24px', borderRadius: '12px', width: '100%', maxWidth: '500px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }} onClick={e => e.stopPropagation()}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '16px' }}>
                                <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Pagamento de Mensalidade</h3>
                                <button onClick={() => setShowSubPaymentId(null)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#64748b' }}><X size={20} /></button>
                            </div>
                            <PaymentManager 
                                refId={sub.id} 
                                refType="package" 
                                totalDue={Number(sub.total_price || (sub as any).service_packages?.total_price || 0)}
                                onStatusChange={(newStatus) => {
                                    if (newStatus === 'paid') {
                                        setShowSubPaymentId(null)
                                        getPetSubscriptions(selectedPet!.id).then(setPetSubscriptions)
                                        alert('Pagamento registrado!')
                                    }
                                }}
                            />
                        </div>
                    </div>
                )
            })()}

            {/* MODAL DE AJUSTE (EDIT) DE MENSALIDADE */}
            {editingSubId && (() => {
                const sub = petSubscriptions.find((s: any) => s.id === editingSubId)
                if (!sub) return null
                const plan = sub.service_packages
                return (
                    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', background: 'rgba(0,0,0,0.5)' }} onClick={() => setEditingSubId(null)}>
                        <div style={{ background: 'var(--bg-primary)', padding: '2rem', borderRadius: '20px', width: '100%', maxWidth: '520px', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }} onClick={e => e.stopPropagation()}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '20px' }}>
                                <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>⚙️ Ajustar Mensalidade — {plan?.name}</h3>
                                <button onClick={() => setEditingSubId(null)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#64748b' }}><X size={20} /></button>
                            </div>
                            
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                                <div style={{ background: 'var(--bg-tertiary)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                    <div style={{ fontSize: '0.82rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-secondary)' }}>🗓️ Agendamento Individual por Serviço</div>
                                    {plan?.package_items?.map((item: any) => {
                                        const svcSchedule = subSchedules[item.service_id] || { days: [], time: '09:00' }
                                        const svcName = item.services?.name || 'Serviço'
                                        
                                        return (
                                            <div key={item.service_id} style={{ display: 'flex', flexDirection: 'column', gap: '6px', paddingBottom: '10px', borderBottom: '1px dashed var(--border)' }}>
                                                <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                                                    {svcName} ({item.quantity || 1}x no mês)
                                                </div>
                                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                                                     {['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map((day, idx) => {
                                                         const isChecked = svcSchedule.days.includes(idx)
                                                         return (
                                                             <button
                                                                 key={idx}
                                                                 type="button"
                                                                 onClick={() => {
                                                                     const updatedDays = isChecked 
                                                                         ? svcSchedule.days.filter(d => d !== idx)
                                                                         : [...svcSchedule.days, idx].sort()
                                                                     setSubSchedules(prev => ({
                                                                         ...prev,
                                                                         [item.service_id]: { ...svcSchedule, days: updatedDays }
                                                                     }))
                                                                 }}
                                                                 style={{
                                                                     padding: '4px 8px',
                                                                     borderRadius: '20px',
                                                                     border: '1.5px solid',
                                                                     borderColor: isChecked ? 'var(--primary)' : 'var(--border)',
                                                                     background: isChecked ? 'var(--primary)' : 'transparent',
                                                                     color: isChecked ? '#fff' : 'var(--text-secondary)',
                                                                     fontWeight: isChecked ? 700 : 400,
                                                                     fontSize: '0.7rem',
                                                                     cursor: 'pointer',
                                                                     transition: 'all 0.15s'
                                                                 }}
                                                             >
                                                                 {day}
                                                             </button>
                                                         )
                                                     })}
                                                </div>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '2px' }}>
                                                     <label style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>Horário Fixo:</label>
                                                     <input
                                                         type="time"
                                                         className={styles.input}
                                                         value={svcSchedule.time}
                                                         onChange={e => {
                                                             const val = e.target.value
                                                             setSubSchedules(prev => ({
                                                                 ...prev,
                                                                 [item.service_id]: { ...svcSchedule, time: val }
                                                             }))
                                                         }}
                                                         style={{ fontSize: '0.75rem', width: '100px', padding: '2px 4px', height: '28px' }}
                                                     />
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>

                            <div style={{ marginTop: '0.75rem', padding: '10px 12px', background: 'var(--bg-tertiary)', borderRadius: '8px', border: '1px solid var(--border)' }}>
                                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', color: 'var(--text-primary)', cursor: 'pointer' }}>
                                    <input 
                                        type="checkbox" 
                                        checked={editSubUpdateFutureSessions} 
                                        onChange={e => setEditSubUpdateFutureSessions(e.target.checked)} 
                                        style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                                    />
                                    <span>🗓️ Mover automaticamente os agendamentos pendentes deste mês para o novo dia/horário</span>
                                </label>
                            </div>

                            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '1.25rem', paddingTop: '1.25rem', borderTop: '1px solid var(--border)' }}>
                                <button type="button" onClick={() => setEditingSubId(null)} style={{ padding: '0.6rem 1.25rem', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', cursor: 'pointer', fontWeight: 600 }}>Cancelar</button>
                                <button
                                    onClick={async () => {
                                        // Constrói creditSchedules para enviar
                                        const creditSchedules = Object.keys(subSchedules).map(serviceId => ({
                                            service_id: serviceId,
                                            preferred_days_of_week: subSchedules[serviceId].days.length > 0 ? subSchedules[serviceId].days : null,
                                            preferred_time: subSchedules[serviceId].time || null
                                        }))

                                        const res = await updateSubscriptionContract(sub.id, null, null, creditSchedules, null, editSubUpdateFutureSessions)
                                        if (res.success) {
                                            alert(res.message)
                                            setEditingSubId(null)
                                            getPetSubscriptions(selectedPet!.id).then(setPetSubscriptions)
                                        } else alert(res.message)
                                    }}
                                    style={{ padding: '0.6rem 1.5rem', borderRadius: '10px', border: 'none', background: 'var(--gradient-primary)', color: 'white', cursor: 'pointer', fontWeight: 700, fontSize: '0.95rem' }}
                                >
                                    Salvar Alterações
                                </button>
                            </div>
                        </div>
                    </div>
                )
            })()}

            {/* MODAL DO SISTEMA: REAGENDAR SESSÃO */}
            {reschedulingSession && (
                <div style={{ position: 'fixed', inset: 0, zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(3px)' }} onClick={() => setReschedulingSession(null)}>
                    <div style={{ background: 'var(--bg-primary)', padding: '24px', borderRadius: '16px', border: '1px solid var(--border)', width: '100%', maxWidth: '380px', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)' }} onClick={e => e.stopPropagation()}>
                        <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '16px', color: 'var(--text-primary)' }}>🗓️ Reagendar Sessão</h3>
                        
                        <div className={styles.formGroup} style={{ marginBottom: '20px' }}>
                            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>Nova Data e Horário</label>
                            <input 
                                type="datetime-local" 
                                className={styles.input}
                                value={rescheduleDateTime}
                                onChange={e => setRescheduleDateTime(e.target.value)}
                                style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                            />
                        </div>

                        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                            <button 
                                type="button" 
                                onClick={() => setReschedulingSession(null)}
                                style={{ padding: '8px 16px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '0.9rem', fontWeight: 600 }}
                            >
                                Cancelar
                            </button>
                            <button 
                                type="button"
                                onClick={async () => {
                                    if (!rescheduleDateTime) return alert('Selecione uma data e horário válidos.')
                                    const isoDate = rescheduleDateTime.length === 16 ? `${rescheduleDateTime}:00` : rescheduleDateTime
                                    
                                    const sub = petSubscriptions.find((sub: any) => sub.id === showSubSessionsId)
                                    if (!sub) return alert('Assinatura não encontrada.')
                                    
                                    const res = await reschedulePackageSession(reschedulingSession.id, isoDate, true, selectedPet!.id, sub.org_id, reschedulingSession.service_id)
                                    if (res.success) {
                                        alert(res.message)
                                        setReschedulingSession(null)
                                        getPetSubscriptions(selectedPet!.id).then(setPetSubscriptions)
                                    } else alert(res.message)
                                }}
                                style={{ padding: '8px 20px', borderRadius: '8px', border: 'none', background: 'var(--gradient-primary)', color: 'white', cursor: 'pointer', fontSize: '0.9rem', fontWeight: 700 }}
                            >
                                Confirmar
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal de Laudo Laboratorial */}
            {selectedLabRequestId && (
                <LabResultModal
                    requestId={selectedLabRequestId}
                    readOnly={selectedLabReadOnly}
                    onClose={() => setSelectedLabRequestId(null)}
                    onSuccess={() => {
                        if (selectedPet) {
                            getLabRequests({ pet_id: selectedPet.id }).then(setPetLabRequests)
                        }
                    }}
                />
            )}
        </div>
    )
}

export default function PetsPage() {
    return (
        <ErrorBoundary fallbackTitle="Erro na Ficha do Pet">
            <PlanGuard requiredModule="pets">
                <Suspense fallback={<div>Carregando...</div>}>
                    <PetsContent />
                </Suspense>
            </PlanGuard>
        </ErrorBoundary>
    )
}
