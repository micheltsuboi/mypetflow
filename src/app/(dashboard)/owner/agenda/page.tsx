'use client'
/* eslint-disable react-hooks/exhaustive-deps */

import { useState, useEffect, useCallback, useActionState, useRef, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import styles from './page.module.css'
import { createClient } from '@/lib/supabase/client'
import {
    createAppointment,
    updateAppointment,
    deleteAppointment,
    updateChecklist,
    updateAppointmentStatus,
    updatePetPreferences,
    sendAppointmentRemindersTomorrow
} from '@/app/actions/appointment'
import { checkInAppointment, checkOutAppointment } from '@/app/actions/checkInOut'
import {
    createScheduleBlock,
    deleteScheduleBlock
} from '@/app/actions/schedule'
import DateInput from '@/components/ui/DateInput'
import {
    getVeterinarians,
    startConsultation
} from '@/app/actions/veterinary'
import { Trash2, ChevronLeft, ChevronRight } from 'lucide-react'
import PlanGuard from '@/components/modules/PlanGuard'
import EditAppointmentModal from '@/components/EditAppointmentModal'
import ServiceExecutionModal from '@/components/ServiceExecutionModal'
import EmitirNFModal from '@/components/EmitirNFModal'
import AppointmentCard from '@/components/ui/AppointmentCard'
import ConfirmationModal from '@/components/ui/ConfirmationModal'
import SendWhatsAppModal, { WhatsAppRecipient } from '@/components/SendWhatsAppModal'
import ConsultationModal from '@/components/modules/ConsultationModal'
import { format } from 'date-fns'
import PetSearchSelect from '@/components/ui/PetSearchSelect'
import { searchTutorsForPDV, checkoutCart } from '@/app/actions/petshop'
import PageHelpModal from '@/components/ui/PageHelpModal'
import { getBestWhatsAppPhone } from '@/utils/formatters'
import {
    formatLocalDate,
    getMonthGridRange,
    getFutureMonthStartsInRange,
    stepDateByViewMode,
    buildProjectedSubscriptionAppointments,
    SubscriptionProjectionSource
} from '@/utils/agenda-helpers'

interface Customer {
    id?: string
    name: string
    phone_1?: string | null
    phone_2?: string | null
}

interface Pet {
    id: string
    name: string
    species: string
    breed: string | null
    customers: Customer | null
    perfume_allowed: boolean
    accessories_allowed: boolean
    special_care: string | null
    is_adapted?: boolean
}

interface ServiceCategory {
    id: string
    name: string
    color: string
    icon: string
}

interface Service {
    id: string
    name: string
    duration_minutes?: number
    base_price: number
    category_id: string
    category?: string
    target_species?: string
    service_categories?: ServiceCategory
    scheduling_rules?: { day: number, species: string[] }[]
}

interface Appointment {
    id: string
    pet_id: string
    service_id: string
    scheduled_at: string
    status: 'pending' | 'confirmed' | 'in_progress' | 'done' | 'canceled' | 'cancelled'
    checklist: any
    notes: string | null
    actual_check_in: string | null
    actual_check_out: string | null
    check_in_date?: string | null
    check_out_date?: string | null
    pets: Pet | null
    services: Service | null
    calculated_price?: number | null
    final_price?: number | null
    discount_percent?: number | null
    discount_type?: string | null
    discount?: number | null
    payment_status?: string | null
    payment_method?: string | null
    is_package?: boolean | null
    package_credit_id?: string | null
    session_number?: number
    total_sessions?: number
    veterinarian_id?: string | null
    is_projected_subscription?: boolean
    subscription_package_id?: string
}

interface ScheduleBlock {
    id: string
    start_at: string
    end_at: string
    reason: string
    allowed_species?: string[] | null
    blocked_categories?: string[] | null
}

function normalizeChecklist(raw: any[] | undefined): { text: string, completed: boolean, completed_at: string | null }[] {
    if (!raw || raw.length === 0) return []
    return raw.map((item: any) => ({
        text: item.text || item.label || item.item || 'Item',
        completed: item.completed ?? item.checked ?? item.done ?? false,
        completed_at: item.completed_at || null
    }))
}

const initialState = { message: '', success: false }

function AgendaContent() {
    const supabase = createClient()
    const router = useRouter()
    const searchParams = useSearchParams()
    const initializedFromURL = useRef(false)

    // Data State
    const [appointments, setAppointments] = useState<Appointment[]>([])
    const [blocks, setBlocks] = useState<ScheduleBlock[]>([])
    const [paidMap, setPaidMap] = useState<Record<string, number>>({})
    const [planFeatures, setPlanFeatures] = useState<string[]>([])
    const [pets, setPets] = useState<Pet[]>([])
    const [services, setServices] = useState<Service[]>([])
    const [categories, setCategories] = useState<ServiceCategory[]>([])
    const [vets, setVets] = useState<any[]>([])

    // Custom Confirmation Modal State
    const [confirmModal, setConfirmModal] = useState<{
        isOpen: boolean
        title: string
        message: string
        confirmLabel?: string
        cancelLabel?: string
        confirmColor?: string
        type?: 'danger' | 'warning' | 'success' | 'info'
        onConfirm: () => Promise<void> | void
    }>({
        isOpen: false,
        title: '',
        message: '',
        onConfirm: () => {}
    })

    const showConfirm = (options: {
        title: string
        message: string
        confirmLabel?: string
        cancelLabel?: string
        confirmColor?: string
        type?: 'danger' | 'warning' | 'success' | 'info'
        onConfirm: () => Promise<void> | void
    }) => {
        setConfirmModal({
            isOpen: true,
            ...options
        })
    }

    // Modal de envio manual de WhatsApp
    const [whatsAppModalOpen, setWhatsAppModalOpen] = useState(false)
    const [whatsAppRecipient, setWhatsAppRecipient] = useState<WhatsAppRecipient | null>(null)

    const handleOpenWhatsAppModal = (appt: any) => {
        if (!appt) return
        const petObj = appt.pets as any
        const customer = petObj?.customers as any
        const tutorName = customer?.name || appt.customer_name || 'Tutor'
        const tutorPhone = getBestWhatsAppPhone(customer?.phone_1, customer?.phone_2) || appt.customer_phone || ''
        
        let scheduledDate = ''
        let scheduledTime = ''
        if (appt.scheduled_at) {
            const d = new Date(appt.scheduled_at)
            scheduledDate = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Sao_Paulo' })
            scheduledTime = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })
        } else if (appt.check_in_date && appt.check_out_date) {
            scheduledDate = `${appt.check_in_date} a ${appt.check_out_date}`
            scheduledTime = 'entrada'
        }

        setWhatsAppRecipient({
            name: tutorName,
            phone: tutorPhone,
            petName: petObj?.name || 'Pet',
            serviceName: appt.services?.name || 'Atendimento',
            scheduledDate,
            scheduledTime,
            price: Number(appt.final_price || appt.calculated_price || 0),
            appointmentId: appt.id,
            customerId: appt.customer_id || petObj?.customer_id
        })
        setWhatsAppModalOpen(true)
    }

    // UI State
    const [todayStr] = useState(() => {
        const d = new Date()
        const y = d.getFullYear()
        const m = (d.getMonth() + 1).toString().padStart(2, '0')
        const day = d.getDate().toString().padStart(2, '0')
        return `${y}-${m}-${day}`
    })

    const [selectedDate, setSelectedDate] = useState<string>(todayStr)
    const [viewMode, setViewMode] = useState<'day' | 'week' | 'month'>('month')
    const [isMobile, setIsMobile] = useState(false)
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        if (typeof window === 'undefined') return
        const mq = window.matchMedia('(max-width: 768px)')
        const update = () => setIsMobile(mq.matches)
        update()
        mq.addEventListener('change', update)
        return () => mq.removeEventListener('change', update)
    }, [])
    const [searchTerm, setSearchTerm] = useState('')

    const [categoryFilter, setCategoryFilter] = useState<string>('')
    const [isVet, setIsVet] = useState(false)
    const [isAdmin, setIsAdmin] = useState(false)

    // Modal State
    const [showNewModal, setShowNewModal] = useState(false)
    const [showDetailModal, setShowDetailModal] = useState(false)
    const [showBlockModal, setShowBlockModal] = useState(false)

    // Selection State
    const [selectedHourSlot, setSelectedHourSlot] = useState<string | null>(null)
    const [preSelectedPetId, setPreSelectedPetId] = useState<string | null>(null)
    const [preSelectedServiceId, setPreSelectedServiceId] = useState<string | null>(null)
    const [selectedServiceId, setSelectedServiceId] = useState<string>('')
    const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null)
    const [selectedConsultation, setSelectedConsultation] = useState<any | null>(null)
    const [showConsultationModal, setShowConsultationModal] = useState(false)
    const [isEditing, setIsEditing] = useState(false)
    const [showNFModal, setShowNFModal] = useState(false)

    // Checklist State
    const [currentChecklist, setCurrentChecklist] = useState<any[]>([])

    // Lembretes WhatsApp
    const [isSendingReminders, setIsSendingReminders] = useState(false)

    const handleSendTomorrowReminders = async () => {
        if (!confirm('Deseja enviar lembretes automáticos de agendamento via WhatsApp para todos os clientes com horário agendado para amanhã?')) return
        setIsSendingReminders(true)
        try {
            const res = await sendAppointmentRemindersTomorrow()
            if (res.success) {
                alert(res.message || 'Lembretes enviados com sucesso!')
            } else {
                alert('Aviso: ' + (res.message || 'Erro ao enviar lembretes'))
            }
        } catch (e: any) {
            alert('Erro ao enviar lembretes: ' + e.message)
        } finally {
            setIsSendingReminders(false)
        }
    }

    // URL Params init
    useEffect(() => {
        if (!initializedFromURL.current && searchParams) {
            const mode = searchParams.get('mode')
            const pId = searchParams.get('petId')
            const cat = searchParams.get('category')

            if (mode === 'new') {
                if (pId) setPreSelectedPetId(pId)
                if (cat) setCategoryFilter(cat)
                setShowNewModal(true)
            }
            initializedFromURL.current = true
        }
    }, [searchParams])

    // Validation State
    const [bookingError, setBookingError] = useState<string | null>(null)

    // Actions
    const [createState, createAction, isCreatePending] = useActionState(createAppointment, initialState)
    const [updateState, updateAction, isUpdatePending] = useActionState(updateAppointment, initialState)
    const [blockState, blockAction, isBlockPending] = useActionState(createScheduleBlock, initialState)

    // Debug state change
    useEffect(() => {
        if (blockState.message) {
            console.log('[Agenda] blockState updated:', blockState)
        }
    }, [blockState])

    const fetchData = useCallback(async () => {
        try {
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) return

            const { data: profile } = await supabase.from('profiles').select('org_id, role').eq('id', user.id).single()
            if (!profile?.org_id) return

            // Buscar features do plano
            if (profile.role === 'superadmin') {
                setPlanFeatures(['financeiro', 'petshop', 'creche', 'hospedagem', 'agenda', 'ponto', 'pacotes', 'servicos', 'pets', 'tutores', 'usuarios', 'clinica_vet', 'banho_tosa', 'hospital', 'assessment', 'nota_fiscal', 'cashback']);
            } else {
                const { data: org } = await supabase.from('organizations').select('saas_plans(features)').eq('id', profile.org_id).maybeSingle()
                if (org?.saas_plans) setPlanFeatures((org.saas_plans as any).features || [])
            }

            // Calculate Date Range based on viewMode
            const [y, m, d] = selectedDate.split('-').map(Number)
            let start = new Date(y, m - 1, d, 0, 0, 0, 0)
            let end = new Date(y, m - 1, d, 23, 59, 59, 999)

            if (viewMode === 'day') {
                // já configurado de 00:00:00.000 até 23:59:59.999
            } else if (viewMode === 'week') {
                const day = start.getDay()
                const diff = start.getDate() - day + (day === 0 ? -6 : 1)
                start = new Date(y, m - 1, diff, 0, 0, 0, 0)
                end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 23, 59, 59, 999)
            } else {
                const { gridStart, gridEnd } = getMonthGridRange(y, m - 1)
                start = gridStart
                end = gridEnd
            }

            const startDateStr = start.toISOString()
            const endDateStr = end.toISOString()
            const startDayStr = formatLocalDate(start)
            const endDayStr = formatLocalDate(end)
            const futureMonthStarts = getFutureMonthStartsInRange(start, end, todayStr)

            // Preparar todas as promises para executar em paralelo
            const vetsPromise = getVeterinarians()

            const petsPromise = pets.length === 0
                ? supabase.from('pets').select('id, name, species, breed, customers!inner(name, org_id), perfume_allowed, accessories_allowed, special_care, is_adapted').eq('customers.org_id', profile.org_id).order('name')
                : Promise.resolve({ data: null })

            const servicesPromise = services.length === 0
                ? supabase.from('services').select('id, name, duration_minutes, base_price, category_id, target_species, scheduling_rules, service_categories (id, name, color, icon)').eq('org_id', profile.org_id).order('name')
                : Promise.resolve({ data: null, error: null })

            const blocksPromise = supabase.from('schedule_blocks').select('*').eq('org_id', profile.org_id).lt('start_at', endDateStr).gt('end_at', startDateStr)
            
            const txsPromise = supabase
                .from('financial_transactions')
                .select('reference_id, amount')
                .eq('org_id', profile.org_id)
                .eq('type', 'income')
                .not('reference_id', 'is', null)

            const apptsPromise = supabase.from('appointments').select(`
                    id, pet_id, service_id, scheduled_at, status, checklist, notes,
                    calculated_price, final_price, discount_percent, discount_type, discount, payment_status, payment_method,
                    actual_check_in, actual_check_out, check_in_date, check_out_date,
                    is_package, package_credit_id,
                    pets ( name, species, breed, perfume_allowed, accessories_allowed, special_care, is_adapted, customers ( id, name, phone_1, phone_2 )),
                    services ( id, name, duration_minutes, base_price, category_id, service_categories ( name, color, icon )),
                    package_sessions ( 
                        session_number, 
                        customer_package_id,
                        customer_packages ( is_subscription )
                    )
                `).eq('org_id', profile.org_id).or(`and(scheduled_at.gte.${startDateStr},scheduled_at.lte.${endDateStr}),and(check_in_date.lte.${endDayStr},check_out_date.gte.${startDayStr})`).not('status', 'in', '("canceled","cancelled")')

            const futureSubsPromise = futureMonthStarts.length > 0
                ? supabase.from('customer_packages').select(`
                    id, pet_id, total_price, preferred_day_of_week, preferred_days_of_week, preferred_time,
                    pets ( id, name, species, breed, perfume_allowed, accessories_allowed, special_care, is_adapted, customers ( id, name, phone_1, phone_2 ) ),
                    package_credits (
                        service_id, total_quantity, preferred_days_of_week, preferred_time, recurrence_type,
                        services ( id, name, duration_minutes, base_price, category_id, service_categories ( name, color, icon ) )
                    )
                `).eq('org_id', profile.org_id).eq('is_subscription', true).eq('is_active', true).eq('paused', false)
                : Promise.resolve({ data: null, error: null })

            // Aguardar todas de uma vez
            const [vetsRes, petsRes, servicesRes, blocksRes, apptsRes, txsRes, futureSubsRes] = await Promise.all([
                vetsPromise, petsPromise, servicesPromise, blocksPromise, apptsPromise, txsPromise, futureSubsPromise
            ])

            // Processar resultados
            const isUserAdmin = profile?.role === 'admin' || profile?.role === 'owner' || profile?.role === 'superadmin' || profile?.role === 'staff'
            setIsAdmin(isUserAdmin)

            const isUserVet = vetsRes ? vetsRes.some((v: any) => v.user_id === user.id) : false
            setIsVet(isUserVet)

            if (isUserVet && !isUserAdmin) {
                setCategoryFilter('Clínica Veterinária')
            }
            
            setVets(vetsRes || [])

            if (petsRes.data) setPets(petsRes.data as any)

            if (servicesRes.error) console.error('[Agenda] Error fetching services:', servicesRes.error)
            if (servicesRes.data) {
                setServices(servicesRes.data as unknown as Service[])
                const cats: ServiceCategory[] = []
                const seen = new Set()
                servicesRes.data.forEach((item: any) => {
                    const sc = item.service_categories
                    if (sc && !seen.has(sc.id || sc[0]?.id)) {
                        const catObj = Array.isArray(sc) ? sc[0] : sc
                        if (catObj) {
                            seen.add(catObj.id)
                            cats.push(catObj)
                        }
                    }
                })
                setCategories(cats)
            }

            if (blocksRes.data) setBlocks(blocksRes.data)

            // Processar transações para o paidMap
            const newPaidMap: Record<string, number> = {}
            if (txsRes.data) {
                txsRes.data.forEach((t: any) => {
                    newPaidMap[t.reference_id] = (newPaidMap[t.reference_id] || 0) + Number(t.amount)
                })
            }
            setPaidMap(newPaidMap)

            if (apptsRes.error) console.error(apptsRes.error)
            if (apptsRes.data) {
                let rawAppts = apptsRes.data as any[]
                
                // Identify package/subscription IDs to fetch monthly counts for subscriptions
                const subscriptionContracts = new Set<string>()
                const packageContracts = new Set<string>()

                rawAppts.forEach(a => {
                    const sess = Array.isArray(a.package_sessions) ? a.package_sessions[0] : a.package_sessions
                    if (sess) {
                        const isSub = Array.isArray(sess.customer_packages) 
                            ? sess.customer_packages[0]?.is_subscription 
                            : sess.customer_packages?.is_subscription
                        
                        if (isSub) subscriptionContracts.add(sess.customer_package_id)
                        else packageContracts.add(sess.customer_package_id)
                    }
                })

                // Fetch total counts for regular packages (credits)
                const totalMap: Record<string, number> = {}
                if (packageContracts.size > 0) {
                    const { data: creditData } = await supabase
                        .from('package_credits')
                        .select('customer_package_id, total_quantity')
                        .in('customer_package_id', Array.from(packageContracts))
                    
                    creditData?.forEach((c: any) => {
                        if (!totalMap[c.customer_package_id] || c.total_quantity > totalMap[c.customer_package_id]) {
                            totalMap[c.customer_package_id] = c.total_quantity
                        }
                    })
                }

                // Count sessions per month for subscriptions (to show correct total e.g. "3 de 4")
                const monthlyCountMap: Record<string, number> = {}
                if (subscriptionContracts.size > 0) {
                    // Always calculate full month range for session count, regardless of current viewMode
                    const [selY, selM, selD] = selectedDate.split('-').map(Number)
                    const countStart = new Date(selY, selM - 1, selD)
                    countStart.setDate(1)
                    countStart.setHours(0,0,0,0)
                    const countEnd = new Date(countStart.getFullYear(), countStart.getMonth() + 1, 0)
                    countEnd.setHours(23,59,59,999)

                    const { data: allSessionsMonth } = await supabase
                        .from('package_sessions')
                        .select('customer_package_id')
                        .in('customer_package_id', Array.from(subscriptionContracts))
                        .gte('scheduled_at', countStart.toISOString())
                        .lte('scheduled_at', countEnd.toISOString())

                    allSessionsMonth?.forEach((s: any) => {
                        monthlyCountMap[s.customer_package_id] = (monthlyCountMap[s.customer_package_id] || 0) + 1
                    })
                }

                // Map data to appointments
                const processedAppts = rawAppts.map(a => {
                    const sess = Array.isArray(a.package_sessions) ? a.package_sessions[0] : a.package_sessions
                    if (sess) {
                        const isSub = Array.isArray(sess.customer_packages) 
                            ? sess.customer_packages[0]?.is_subscription 
                            : sess.customer_packages?.is_subscription
                        
                        const subPrice = Array.isArray(sess.customer_packages)
                            ? sess.customer_packages[0]?.total_price
                            : sess.customer_packages?.total_price

                        return {
                            ...a,
                            session_number: sess.session_number,
                            total_sessions: isSub ? monthlyCountMap[sess.customer_package_id] : totalMap[sess.customer_package_id],
                            is_subscription_session: isSub,
                            subscription_price: subPrice
                        }
                    }
                    return a
                })

                let filteredAppts = processedAppts as Appointment[]

                // Projetar sessões futuras de mensalidades ativas que ainda não viraram o mês
                if (futureMonthStarts.length > 0 && futureSubsRes?.data && futureSubsRes.data.length > 0) {
                    const subsList = futureSubsRes.data as unknown as SubscriptionProjectionSource[]
                    const subIds = subsList.map(s => s.id)
                    const existingSessionKeys = new Set<string>()

                    if (subIds.length > 0) {
                        const { data: futureSessions } = await supabase
                            .from('package_sessions')
                            .select('customer_package_id, service_id, period_start')
                            .in('customer_package_id', subIds)
                            .in('period_start', futureMonthStarts)

                        futureSessions?.forEach((fs: any) => {
                            if (fs.period_start) {
                                existingSessionKeys.add(`${fs.customer_package_id}|${fs.service_id}|${fs.period_start}`)
                            }
                        })
                    }

                    const existingApptKeys = new Set<string>()
                    processedAppts.forEach((a: any) => {
                        if (a.scheduled_at && a.pet_id && a.service_id) {
                            const dStr = new Date(a.scheduled_at).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
                            existingApptKeys.add(`${a.pet_id}|${a.service_id}|${dStr}`)
                        }
                    })

                    const projectedAppts = buildProjectedSubscriptionAppointments({
                        subscriptions: subsList,
                        futureMonthStarts,
                        existingSessionKeys,
                        existingApptKeys,
                        rangeStartStr: startDayStr,
                        rangeEndStr: endDayStr
                    })

                    filteredAppts = [...filteredAppts, ...projectedAppts].sort(
                        (a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime()
                    )
                }

                if (isUserVet && !isUserAdmin) {
                    filteredAppts = filteredAppts.filter(a => {
                        const sc = (a.services as any)?.service_categories
                        const catName = Array.isArray(sc) ? sc[0]?.name : sc?.name
                        return catName === 'Clínica Veterinária'
                    })
                }
                setAppointments(filteredAppts)
            }

        } catch (error) {
            console.error('Error fetching data:', error)
        } finally {
            setLoading(false)
        }
    }, [selectedDate, viewMode]) // Simplified deps

    useEffect(() => {
        fetchData()
    }, [fetchData])

    useEffect(() => {
        if (createState.success) {
            setShowNewModal(false)
            fetchData()
            // Reset selection
            setSelectedServiceId('')
            setPreSelectedPetId(null)
            setBookingError(null)
        } else if (createState.message) {
            alert(createState.message)
        }
    }, [createState, fetchData])

    useEffect(() => {
        if (updateState.success) {
            setShowDetailModal(false)
            setIsEditing(false)
            fetchData()
        } else if (updateState.message) {
            alert(updateState.message)
        }
    }, [updateState, fetchData])

    // Sincronizar o serviço selecionado sempre que abrir/trocar o agendamento em foco
    useEffect(() => {
        if (selectedAppointment) {
            const sid = selectedAppointment.service_id || (selectedAppointment as any).services?.id || ''
            if (sid) {
                setSelectedServiceId(sid)
            }
        }
    }, [selectedAppointment, isEditing])

    useEffect(() => {
        if (blockState.success) {
            setShowBlockModal(false)
            fetchData()
        } else if (blockState.message) {
            alert(blockState.message)
        }
    }, [blockState, fetchData])

    const validateScheduling = (dateStr: string, svcId: string, pId: string) => {
        if (!dateStr || !svcId || !pId) {
            setBookingError(null)
            return true
        }

        const svc = services.find(s => s.id === svcId)
        const pet = pets.find(p => p.id === pId)

        if (!svc || !pet) {
            setBookingError(null)
            return true
        }

        const petSpecies = pet.species.toLowerCase() === 'cão' || pet.species.toLowerCase() === 'dog' ? 'dog' : 'cat'

        // 1. Check Service Target Species
        if (svc.target_species && svc.target_species !== 'both' && svc.target_species !== petSpecies) {
            setBookingError(`Este serviço é exclusivo para ${svc.target_species === 'dog' ? 'Cães' : 'Gatos'}.`)
            return false
        }

        // 2. Check Schedule Rules (Day of week)
        if (svc.scheduling_rules && svc.scheduling_rules.length > 0) {
            const [y, m, d] = dateStr.split('-').map(Number)
            const dayOfWeek = new Date(y, m - 1, d).getDay()
            const rule = svc.scheduling_rules.find(r => r.day === dayOfWeek)

            if (rule && !rule.species.includes(petSpecies)) {
                const allowed = rule.species.map(s => s === 'dog' ? 'Cães' : 'Gatos').join(' ou ')
                const days = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
                setBookingError(`Este serviço só é permitido para ${allowed} às ${days[dayOfWeek]}s.`)
                return false
            }
        }

        // 3. Check Schedule Blocks (The new Logic)
        // Exempt categories
        const categoryName = (svc.service_categories?.name || svc.category || '').toLowerCase()
        const isExempt = categoryName.includes('creche') || categoryName.includes('hospedagem') || categoryName.includes('hotel')

        if (!isExempt) {
            // Find blocks for this day
            // We need to check if the selected time (or the whole day) is blocked.
            // Since we only have dateStr here, we can check if there are blocks that cover the *start* time.
            // But wait, validateScheduling is called when DATE changes. We might not have TIME yet.
            // However, usually blocks are for specific times or full days.
            // If we have selectedHourSlot, we should check it.

            if (selectedHourSlot) {
                const startDateTime = `${dateStr}T${selectedHourSlot}:00`
                const endDateTimeNumber = parseInt(selectedHourSlot) + (svc.duration_minutes || 60) / 60
                // Simple check: is the START time inside a block?
                // A block is: start_at <= my_start < end_at

                // We need the blocks state. We have 'scheduleBlocks'.
                // Blocks are in ISO or similar. We need to compare properly.

                const myStart = new Date(startDateTime).getTime()

                const conflictingBlock = blocks.find((b: any) => {
                    const blockStart = new Date(b.start_at).getTime()
                    const blockEnd = new Date(b.end_at).getTime()
                    return myStart >= blockStart && myStart < blockEnd
                })

                if (conflictingBlock) {
                    // 1. Check blocked categories
                    const blockCats = conflictingBlock.blocked_categories || []
                    if (blockCats.length > 0) {
                        const svcCatId = svc.category_id || (svc.service_categories as any)?.id
                        if (blockCats.includes(svcCatId)) {
                            setBookingError(`Este serviço (${categoryName}) está bloqueado para este horário: ${conflictingBlock.reason}`)
                            return false
                        }
                    }

                    // 2. Check allowed species (if it's a global block or species-specific)
                    // If blocked_categories is empty, it's a general time block
                    if (blockCats.length === 0) {
                        if (conflictingBlock.allowed_species && conflictingBlock.allowed_species.length > 0) {
                            if (!conflictingBlock.allowed_species.includes(petSpecies)) {
                                const allowed = conflictingBlock.allowed_species.map((s: string) => s === 'dog' ? 'Cães' : 'Gatos').join(' e ')
                                setBookingError(`Horário reservado exclusivamente para ${allowed}.`)
                                return false
                            }
                        } else {
                            // General block (no species/category restriction = blocks EVERYTHING)
                            setBookingError(`Horário bloqueado: ${conflictingBlock.reason}`)
                            return false
                        }
                    }
                }
            }
        }

        setBookingError(null)
        return true
    }

    const handleNewAppointment = (date?: string, hour?: number, petId?: string, serviceId?: string) => {
        let finalDate = date || selectedDate
        let finalSvcId = serviceId || ''
        let finalPetId = petId || ''

        // Check for blocks only for Banho e Tosa or if we want stricter blocking
        // For now, let's allow opening the modal to pick service

        setSelectedDate(finalDate)
        if (hour) setSelectedHourSlot(hour.toString().padStart(2, '0'))
        if (petId) setPreSelectedPetId(petId)
        if (serviceId) setSelectedServiceId(serviceId)
        else setSelectedServiceId('')

        // Trigger validation with potentially updated hour
        validateScheduling(finalDate, finalSvcId, finalPetId) // Note: validateScheduling reads selectedHourSlot from state, which might be stale here if we just set it.
        // Better to pass hour explicitly or useEffect.
        // The simple fix for now is to rely on the fact that we might need to select service/pet in modal anyway.
        // But if we have everything, we want instant validation.
        // Let's rely on the useEffect or the user interaction in the modal.

        setShowNewModal(true)
    }

    const handleOpenDetail = (appt: Appointment) => {
        setSelectedAppointment(appt)
        setSelectedServiceId(appt.service_id || (appt as any).services?.id || '')
        setIsEditing(false)
        setCurrentChecklist(normalizeChecklist(appt.checklist as any[]))
        setShowDetailModal(true)
    }

    const handleDelete = (appt?: Appointment) => {
        const target = appt || selectedAppointment
        if (!target) return
        const petName = target.pets?.name || 'este'

        showConfirm({
            title: 'Cancelar Agendamento',
            message: `Tem certeza que deseja cancelar o agendamento de "${petName}"? Esta ação não pode ser desfeita.`,
            confirmLabel: 'Cancelar Agendamento',
            type: 'danger',
            onConfirm: async () => {
                const res = await deleteAppointment(target.id)
                setShowDetailModal(false)
                setIsEditing(false)
                setConfirmModal(prev => ({ ...prev, isOpen: false }))
                if (res.success) {
                    await fetchData()
                } else {
                    alert(res.message || 'Erro ao cancelar agendamento.')
                }
            }
        })
    }

    const handleSmartAction = (appt: Appointment, action: 'checkin' | 'checkout' | 'start') => {
        const petName = appt.pets?.name || 'Pet'
        
        let modalTitle = 'Confirmar Ação'
        let modalMessage = 'Deseja prosseguir?'
        let confirmBtnLabel = 'Confirmar'
        let modalType: 'danger' | 'warning' | 'success' | 'info' = 'info'

        if (action === 'checkin') {
            modalTitle = 'Confirmar Entrada (Check-in)'
            modalMessage = `Deseja registrar o check-in do pet "${petName}" e iniciar o atendimento?`
            confirmBtnLabel = 'Registrar Check-in'
            modalType = 'success'
        } else if (action === 'checkout') {
            modalTitle = 'Confirmar Saída (Check-out)'
            modalMessage = `Deseja registrar o check-out do pet "${petName}" e finalizar o atendimento?`
            confirmBtnLabel = 'Registrar Check-out'
            modalType = 'warning'
        } else if (action === 'start') {
            modalTitle = 'Iniciar Atendimento'
            modalMessage = `Deseja alterar o status do pet "${petName}" para "Em Andamento"?`
            confirmBtnLabel = 'Iniciar'
            modalType = 'info'
        }

        showConfirm({
            title: modalTitle,
            message: modalMessage,
            confirmLabel: confirmBtnLabel,
            type: modalType,
            onConfirm: async () => {
                let res
                if (action === 'checkin') res = await checkInAppointment(appt.id)
                else if (action === 'checkout') res = await checkOutAppointment(appt.id)
                else if (action === 'start') res = await updateAppointmentStatus(appt.id, 'in_progress')

                if (res?.success) {
                    fetchData()
                    if (action === 'checkin' || action === 'start') {
                        const isVetCategory = (appt.services as any)?.service_categories?.name === 'Clínica Veterinária'
                        
                        if (isVetCategory) {
                            // Se for clínica, inicia a consulta e abre o modal de consulta
                            const consultRes = await startConsultation(appt.id)
                            if (consultRes.success) {
                                setSelectedConsultation(consultRes.data)
                                setShowConsultationModal(true)
                            } else {
                                alert(consultRes.message)
                            }
                            setSelectedAppointment(null) // Não abre o ServiceExecutionModal
                        } else {
                            // Abre o modal de execução após o check-in ou início
                            const updated = {
                                ...appt,
                                status: 'in_progress' as const,
                                actual_check_in: appt.actual_check_in || new Date().toISOString()
                            }
                            setSelectedAppointment(updated)
                        }
                        setIsEditing(false)
                        setShowDetailModal(false) // Fecha o de detalhes se estiver aberto
                    }
                } else {
                    alert(res?.message || 'Erro ao atualizar status')
                }
                setConfirmModal(prev => ({ ...prev, isOpen: false }))
            }
        })
    }

    const getStatusLabel = (status: string) => {
        switch (status) {
            case 'pending': return '⏳ Pendente'
            case 'confirmed': return '✅ Confirmado'
            case 'in_progress': return '🔥 Em Andamento'
            case 'done': return '🏁 Finalizado'
            case 'canceled':
            case 'cancelled':
                return '❌ Cancelado'
            default: return status
        }
    }

    const handleBlockDelete = (id: string) => {
        const block = blocks.find(b => b.id === id)
        const reason = block?.reason || 'este bloqueio'

        showConfirm({
            title: 'Remover Bloqueio de Agenda',
            message: `Tem certeza que deseja remover o bloqueio "${reason}"?`,
            confirmLabel: 'Remover Bloqueio',
            type: 'danger',
            onConfirm: async () => {
                await deleteScheduleBlock(id)
                fetchData()
                setConfirmModal(prev => ({ ...prev, isOpen: false }))
            }
        })
    }

    const handleCreateBlock = async (formData: FormData) => {
        console.log('[Agenda] Creating block...')
        try {
            const res = await createScheduleBlock(null, formData)
            console.log('[Agenda] Block result:', res)
            if (res.success) {
                setShowBlockModal(false)
                fetchData()
            } else {
                alert(res.message)
            }
        } catch (err) {
            console.error('[Agenda] Block error:', err)
            alert('Erro inesperado ao criar bloqueio.')
        }
    }

    const formatTime = (isoString: string) => {
        const date = new Date(isoString)
        // Adjust for timezone offset manually if needed, or rely on browser
        // Simple formatter:
        return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    }

    const renderAppointmentCard = (appt: Appointment, showTime: boolean = false) => {
        return (
            <AppointmentCard
                key={appt.id}
                appt={appt}
                viewMode="active"
                paidMap={paidMap}
                nfMap={{}} // Agenda handles NF differently currently
                planFeatures={planFeatures}
                onCheckIn={(id) => handleSmartAction(appt, 'checkin')}
                onCheckOut={(id) => handleSmartAction(appt, 'checkout')}
                onDelete={(id) => handleDelete(appt)}
                onWhatsAppAction={(a) => handleOpenWhatsAppModal(a)}
                onEdit={(a) => {
                    if (a.is_projected_subscription) {
                        handleOpenDetail(a)
                        return
                    }
                    setSelectedAppointment(a);
                    setSelectedServiceId(a.service_id || (a as any).services?.id || '');
                    setIsEditing(true);
                    setShowDetailModal(true);
                }}
                onViewReport={(a) => handleOpenDetail(a)}
                onStartConsultation={async (a) => {
                    const res = await startConsultation(a.id);
                    if (res.success) {
                        setSelectedConsultation(res.data);
                        setShowConsultationModal(true);
                    } else {
                        alert(res.message);
                    }
                }}
                isVet={isVet && !isAdmin}
                showTime={showTime}
            />
        )
    }

    function HourSlotContent({ children, itemsCount }: { children: React.ReactNode; itemsCount: number }) {
        const scrollRef = useRef<HTMLDivElement>(null)
        const [canScrollLeft, setCanScrollLeft] = useState(false)
        const [canScrollRight, setCanScrollRight] = useState(false)

        const checkScroll = useCallback(() => {
            const el = scrollRef.current
            if (!el) return
            const { scrollLeft, scrollWidth, clientWidth } = el
            setCanScrollLeft(scrollLeft > 8)
            setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 8)
        }, [])

        useEffect(() => {
            const el = scrollRef.current
            if (!el) return

            checkScroll()

            const handleScrollEvent = () => checkScroll()
            el.addEventListener('scroll', handleScrollEvent, { passive: true })
            window.addEventListener('resize', handleScrollEvent)

            let resizeObserver: ResizeObserver | null = null
            if (typeof ResizeObserver !== 'undefined') {
                resizeObserver = new ResizeObserver(() => {
                    checkScroll()
                })
                resizeObserver.observe(el)
            }

            return () => {
                el.removeEventListener('scroll', handleScrollEvent)
                window.removeEventListener('resize', handleScrollEvent)
                if (resizeObserver) resizeObserver.disconnect()
            }
        }, [checkScroll, itemsCount])

        const handleScroll = (direction: 'left' | 'right') => {
            const el = scrollRef.current
            if (!el) return
            const scrollDistance = direction === 'left' ? -320 : 320
            el.scrollBy({ left: scrollDistance, behavior: 'smooth' })
        }

        return (
            <div className={`${styles.hourContentWrapper} ${canScrollLeft ? styles.hasScrollLeft : ''} ${canScrollRight ? styles.hasScrollRight : ''}`}>
                {canScrollLeft && (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation()
                            handleScroll('left')
                        }}
                        className={`${styles.slotScrollBtn} ${styles.slotScrollLeft}`}
                        title="Ver agendamentos anteriores"
                        aria-label="Rolar para esquerda"
                    >
                        <ChevronLeft size={20} />
                    </button>
                )}

                <div ref={scrollRef} className={styles.hourContent}>
                    {children}
                </div>

                {canScrollRight && (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation()
                            handleScroll('right')
                        }}
                        className={`${styles.slotScrollBtn} ${styles.slotScrollRight}`}
                        title="Ver próximos agendamentos"
                        aria-label="Rolar para direita"
                    >
                        <ChevronRight size={20} />
                    </button>
                )}
            </div>
        )
    }

    const renderDayView = () => {
        const hours = Array.from({ length: 11 }, (_, i) => i + 8) // 08h to 18h
        return (
            <div className={styles.dayGrid}>
                {hours.map(h => {
                    const timeStr = `${h.toString().padStart(2, '0')}:00`
                    const slotAppts = appointments.filter(a => {
                        const isMultiday = !!(a.check_in_date && a.check_out_date)
                        const apptDateStr = new Date(a.scheduled_at).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
                        const matchesDay = isMultiday
                            ? (selectedDate >= a.check_in_date! && selectedDate <= a.check_out_date!)
                            : apptDateStr === selectedDate

                        const localH = Number(
                            new Date(a.scheduled_at).toLocaleTimeString('en-US', {
                                hour: '2-digit',
                                hour12: false,
                                timeZone: 'America/Sao_Paulo'
                            })
                        ) % 24

                        // If it's the start day of a multiday or a single day appointment, 
                        // decide which hour it matches.
                        let hourMatches = localH === h

                        // If scheduled before the first visible hour, show in the first hour
                        if (localH < 8 && h === 8) hourMatches = true
                        // If scheduled after the last visible hour, show in the last hour
                        if (localH > 18 && h === 18) hourMatches = true

                        if (isMultiday) {
                            // If it's a middle day, show at 8 AM
                            if (selectedDate > a.check_in_date! && selectedDate <= a.check_out_date!) {
                                hourMatches = h === 8
                            }
                        }

                        const serviceCategory = (a.services as any)?.service_categories
                        const categoryName = Array.isArray(serviceCategory)
                            ? serviceCategory[0]?.name
                            : serviceCategory?.name

                        const matchesCategory = !categoryFilter || categoryName === categoryFilter
                        const matchesSearch = !searchTerm ||
                            a.pets?.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                            a.pets?.customers?.name?.toLowerCase().includes(searchTerm.toLowerCase())

                        return matchesDay && hourMatches && matchesCategory && matchesSearch
                    })

                    const slotBlocks = blocks.filter(b => {
                        const bStart = new Date(b.start_at)
                        const bEnd = new Date(b.end_at)
                        const [y, m, d] = selectedDate.split('-').map(Number)
                        const slotTime = new Date(y, m - 1, d, h)
                        return slotTime >= bStart && slotTime < bEnd
                    })
                    const isBlocked = slotBlocks.length > 0

                    return (
                        <div key={h} className={`${styles.hourRow} ${isBlocked ? styles.blockedRow : ''}`}>
                            <div className={styles.hourLabel}>{timeStr}</div>
                            <HourSlotContent itemsCount={slotAppts.length + slotBlocks.length}>
                                {slotBlocks.map(b => (
                                    <div key={b.id} className={styles.blockedCard}>
                                        🔒 {b.reason}
                                        <button onClick={() => handleBlockDelete(b.id)} style={{ marginLeft: 'auto', background: 'transparent', border: 'none', cursor: 'pointer', color: '#fca311', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                            <Trash2 size={16} />
                                        </button>
                                    </div>
                                ))}
                                {slotAppts.map(a => renderAppointmentCard(a, false))}
                                <button className={styles.addSlotBtn} onClick={() => handleNewAppointment(selectedDate, h)}>
                                    +
                                </button>
                            </HourSlotContent>
                        </div>
                    )
                })}
            </div>
        )
    }

    const filterAppointmentsForDay = (dateStr: string) => {
        return appointments.filter(a => {
            const isMultiday = !!(a.check_in_date && a.check_out_date)
            const apptDateStr = new Date(a.scheduled_at).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
            const matchesDay = isMultiday
                ? (dateStr >= a.check_in_date! && dateStr <= a.check_out_date!)
                : apptDateStr === dateStr

            const serviceCategory = (a.services as any)?.service_categories
            const categoryName = Array.isArray(serviceCategory)
                ? serviceCategory[0]?.name
                : serviceCategory?.name

            const matchesCategory = !categoryFilter || categoryName === categoryFilter
            const matchesSearch = !searchTerm ||
                a.pets?.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                a.pets?.customers?.name?.toLowerCase().includes(searchTerm.toLowerCase())

            return matchesDay && matchesCategory && matchesSearch
        })
    }

    const renderWeekView = () => {
        const weekDays = Array.from({ length: 7 }, (_, i) => {
            const [y, m, d] = selectedDate.split('-').map(Number)
            const date = new Date(y, m - 1, d)
            const day = date.getDay()
            const diff = date.getDate() - day + (day === 0 ? -6 : 1) + i
            date.setDate(diff)
            return date
        })
        const hours = Array.from({ length: 11 }, (_, i) => i + 8)

        if (isMobile) {
            return (
                <div className={styles.mobileWeekContainer}>
                    <div className={styles.mobileWeekStrip}>
                        {weekDays.map(d => {
                            const dateStr = formatLocalDate(d)
                            const dayAppts = filterAppointmentsForDay(dateStr)
                            const isSelected = dateStr === selectedDate
                            const isToday = dateStr === todayStr
                            return (
                                <button
                                    key={dateStr}
                                    type="button"
                                    className={`${styles.mobileWeekDayBtn} ${isSelected ? styles.mobileWeekDayBtnActive : ''} ${isToday ? styles.mobileWeekDayBtnToday : ''}`}
                                    onClick={() => {
                                        setSelectedDate(dateStr)
                                        const el = document.getElementById(`mobile-week-day-${dateStr}`)
                                        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
                                    }}
                                >
                                    <span className={styles.mobileWeekDayName}>
                                        {d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}
                                    </span>
                                    <span className={styles.mobileWeekDayNum}>{d.getDate()}</span>
                                    <span className={styles.mobileWeekDayBadge}>
                                        {dayAppts.length > 0 ? dayAppts.length : '·'}
                                    </span>
                                </button>
                            )
                        })}
                    </div>

                    <div className={styles.mobileWeekList}>
                        {weekDays.map(d => {
                            const dateStr = formatLocalDate(d)
                            const dayAppts = filterAppointmentsForDay(dateStr)
                            const isToday = dateStr === todayStr
                            const isSelected = dateStr === selectedDate
                            const dayTitle = d.toLocaleDateString('pt-BR', {
                                weekday: 'long',
                                day: '2-digit',
                                month: 'short'
                            })

                            return (
                                <div
                                    key={dateStr}
                                    id={`mobile-week-day-${dateStr}`}
                                    className={`${styles.mobileWeekDaySection} ${isSelected ? styles.mobileWeekDaySectionSelected : ''}`}
                                >
                                    <div className={styles.mobileWeekDayHeader}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                            <strong style={{ textTransform: 'capitalize' }}>{dayTitle}</strong>
                                            {isToday && <span className={styles.todayTag}>Hoje</span>}
                                            <span className={styles.countTag}>{dayAppts.length}</span>
                                        </div>
                                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                                            <button
                                                type="button"
                                                className={styles.mobileMiniBtn}
                                                onClick={() => handleNewAppointment(dateStr)}
                                            >
                                                + Agendar
                                            </button>
                                            <button
                                                type="button"
                                                className={styles.mobileMiniBtnSecondary}
                                                onClick={() => { setSelectedDate(dateStr); setViewMode('day') }}
                                            >
                                                Por hora
                                            </button>
                                        </div>
                                    </div>

                                    {dayAppts.length === 0 ? (
                                        <div className={styles.mobileEmptyDay}>
                                            Nenhum agendamento neste dia.
                                        </div>
                                    ) : (
                                        <div className={styles.mobileDayCardsList}>
                                            {dayAppts.map(appt => renderAppointmentCard(appt, true))}
                                        </div>
                                    )}
                                </div>
                            )
                        })}
                    </div>
                </div>
            )
        }

        return (
            <div className={styles.calendarContainer}>
                <div className={styles.mobileScrollHint}>
                    <span>👈 Deslize para os lados para navegar pela semana 👉</span>
                </div>
                <div className={styles.calendarScrollWrapper}>
                    <div className={styles.weekGrid}>
                        <div className={styles.weekHeaderCell}>Hora</div>
                {weekDays.map(d => {
                    const dateStr = formatLocalDate(d)
                    const isToday = dateStr === todayStr
                    return (
                        <div key={dateStr} className={`${styles.weekHeaderCell} ${isToday ? styles.today : ''}`} style={{ fontWeight: dateStr === selectedDate ? 'bold' : 'normal', color: dateStr === selectedDate ? 'var(--primary)' : 'var(--text-primary)' }}>
                            <div>{d.toLocaleDateString('pt-BR', { weekday: 'short' })}</div>
                            <div>{d.getDate()}</div>
                        </div>
                    )
                })}

                {hours.map(h => (
                    <div key={h} style={{ display: 'contents' }}>
                        <div className={styles.weekTimeCell}>{h}:00</div>
                        {weekDays.map(d => {
                            const dateStr = formatLocalDate(d)
                            const slotAppts = appointments.filter(a => {
                                const isMultiday = !!(a.check_in_date && a.check_out_date)
                                const apptDateStr = new Date(a.scheduled_at).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
                                const matchesDay = isMultiday
                                    ? (dateStr >= a.check_in_date! && dateStr <= a.check_out_date!)
                                    : apptDateStr === dateStr

                                const localH = Number(
                                    new Date(a.scheduled_at).toLocaleTimeString('en-US', {
                                        hour: '2-digit',
                                        hour12: false,
                                        timeZone: 'America/Sao_Paulo'
                                    })
                                ) % 24
                                let hourMatches = localH === h

                                // Boundary check for week view
                                if (localH < 8 && h === 8) hourMatches = true
                                if (localH > 18 && h === 18) hourMatches = true

                                if (isMultiday && a.check_in_date && a.check_out_date && dateStr > a.check_in_date && dateStr <= a.check_out_date) {
                                    hourMatches = h === 8 // Middle days at 8 AM
                                }

                                const serviceCategory = (a.services as any)?.service_categories
                                const categoryName = Array.isArray(serviceCategory)
                                    ? serviceCategory[0]?.name
                                    : serviceCategory?.name

                                const matchesCategory = !categoryFilter || categoryName === categoryFilter
                                const matchesSearch = !searchTerm ||
                                    a.pets?.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                                    a.pets?.customers?.name?.toLowerCase().includes(searchTerm.toLowerCase())

                                return matchesDay && hourMatches && matchesCategory && matchesSearch
                            })
                            const [y, m, dayNum] = dateStr.split('-').map(Number)
                            const slotTime = new Date(y, m - 1, dayNum, h)
                            const slotBlocks = blocks.filter(b => {
                                const bStart = new Date(b.start_at)
                                const bEnd = new Date(b.end_at)
                                return slotTime >= bStart && slotTime < bEnd
                            })
                            const isBlocked = slotBlocks.length > 0

                            const isToday = dateStr === todayStr
                            return (
                                <div
                                    key={`${dateStr}-${h}`}
                                    className={`${styles.weekCell} ${isBlocked ? styles.blockedCell : ''} ${isToday ? styles.today : ''}`}
                                    onClick={() => { setSelectedDate(dateStr); setViewMode('day') }}
                                >
                                    {isBlocked && <div className={styles.weekBlockIndicator}>🔒</div>}
                                    {slotAppts.map(appt => {
                                        const serviceCategory = (appt.services as any)?.service_categories
                                        const categoryColor = serviceCategory?.color || (Array.isArray(serviceCategory) ? serviceCategory[0]?.color : '#3B82F6')
                                        const petName = appt.pets?.name || 'Pet'
                                        const isPkg = appt.is_package || appt.package_credit_id
                                        const isSubSession = (appt as any).is_subscription_session
                                        const isProjected = Boolean(appt.is_projected_subscription)
                                        return (
                                            <div
                                                key={appt.id}
                                                className={`${styles.weekEventPill} ${isProjected ? styles.projectedPill : ''}`}
                                                style={{ backgroundColor: isPkg ? (isSubSession ? '#10b981' : '#8b5cf6') : categoryColor }}
                                                title={`${isPkg ? (isSubSession ? '🔄 ' : '📦 ') : ''}${petName} - ${appt.services?.name}${isProjected ? ' (Previsto)' : ''}`}
                                                onClick={(e) => {
                                                    e.stopPropagation()
                                                    handleOpenDetail(appt)
                                                }}
                                            >
                                                {isPkg ? (isSubSession ? '🔄 ' : '📦 ') : ''}{petName}
                                            </div>
                                        )
                                    })}
                                </div>
                            )
                        })}
                    </div>
                ))}
                    </div>
                </div>
            </div>
        )
    }

    const renderMonthView = () => {
        const [y, m] = selectedDate.split('-').map(Number)
        const year = y
        const month = m - 1
        const { cells } = getMonthGridRange(year, month)

        if (isMobile) {
            const selectedDayAppts = filterAppointmentsForDay(selectedDate)
            const [sy, sm, sd] = selectedDate.split('-').map(Number)
            const selectedDateObj = new Date(sy, sm - 1, sd)
            const selectedDayLabel = selectedDateObj.toLocaleDateString('pt-BR', {
                weekday: 'short',
                day: '2-digit',
                month: 'short'
            })

            return (
                <div className={styles.mobileMonthWrapper}>
                    <div className={styles.monthGridMobile}>
                        {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((label, idx) => (
                            <div key={idx} className={styles.monthHeaderMobile}>{label}</div>
                        ))}
                        {cells.map(cell => {
                            const dayAppts = filterAppointmentsForDay(cell.dateStr)
                            const isToday = cell.dateStr === todayStr
                            const isSelected = cell.dateStr === selectedDate
                            const dotColors = dayAppts.slice(0, 3).map(appt => {
                                const sc = (appt.services as any)?.service_categories
                                const categoryColor = (Array.isArray(sc) ? sc[0]?.color : sc?.color) || '#3B82F6'
                                const isPkg = appt.is_package || appt.package_credit_id
                                const isSub = (appt as any).is_subscription_session
                                return isPkg ? (isSub ? '#10b981' : '#8b5cf6') : categoryColor
                            })

                            return (
                                <button
                                    key={cell.dateStr}
                                    type="button"
                                    className={`${styles.monthCellMobile} ${cell.isOutsideMonth ? styles.monthCellOutside : ''} ${isToday ? styles.today : ''} ${isSelected ? styles.monthCellSelected : ''}`}
                                    onClick={() => setSelectedDate(cell.dateStr)}
                                >
                                    <div className={styles.monthDateMobileRow}>
                                        <span className={styles.monthDateMobile}>{cell.day}</span>
                                        {cell.isOutsideMonth && (cell.day === 1 || cell.dateStr === cells[0].dateStr) && (
                                            <span className={styles.monthOutsideTag}>{cell.monthShort}</span>
                                        )}
                                    </div>
                                    <div className={styles.monthDotsRow}>
                                        {dotColors.map((col, idx) => (
                                            <span key={idx} className={styles.monthDotMini} style={{ backgroundColor: col }} />
                                        ))}
                                        {dayAppts.length > 3 && (
                                            <span className={styles.monthDotMore}>+{dayAppts.length - 3}</span>
                                        )}
                                    </div>
                                </button>
                            )
                        })}
                    </div>

                    <div className={styles.mobileDayPanel}>
                        <div className={styles.mobileDayPanelHeader}>
                            <div>
                                <strong style={{ textTransform: 'capitalize', fontSize: '1rem' }}>{selectedDayLabel}</strong>
                                <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                                    {selectedDayAppts.length} agendamento(s)
                                </span>
                            </div>
                            <div style={{ display: 'flex', gap: '0.4rem' }}>
                                <button
                                    type="button"
                                    className={styles.mobileMiniBtn}
                                    onClick={() => handleNewAppointment(selectedDate)}
                                >
                                    + Agendar
                                </button>
                                <button
                                    type="button"
                                    className={styles.mobileMiniBtnSecondary}
                                    onClick={() => setViewMode('day')}
                                >
                                    Ver por hora
                                </button>
                            </div>
                        </div>

                        {selectedDayAppts.length === 0 ? (
                            <div className={styles.mobileEmptyDay}>
                                Nenhum agendamento para este dia.
                            </div>
                        ) : (
                            <div className={styles.mobileDayCardsList}>
                                {selectedDayAppts.map(appt => renderAppointmentCard(appt, true))}
                            </div>
                        )}
                    </div>
                </div>
            )
        }

        return (
            <div className={styles.calendarContainer}>
                <div className={styles.calendarScrollWrapper}>
                    <div className={styles.monthGrid}>
                        {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(dayLabel => (
                            <div key={dayLabel} className={styles.monthHeader}>{dayLabel}</div>
                        ))}
                        {cells.map(cell => {
                            const dayAppts = filterAppointmentsForDay(cell.dateStr)
                            const isToday = cell.dateStr === todayStr
                            return (
                                <div
                                    key={cell.dateStr}
                                    className={`${styles.monthCell} ${cell.isOutsideMonth ? styles.monthCellOutside : ''} ${isToday ? styles.today : ''}`}
                                    onClick={() => { setSelectedDate(cell.dateStr); setViewMode('day') }}
                                >
                                    <div className={styles.monthDateHeader}>
                                        <span className={styles.monthDate}>{cell.day}</span>
                                        {cell.isOutsideMonth && (
                                            <span className={styles.monthOutsideLabel}>{cell.monthShort}</span>
                                        )}
                                    </div>
                                    {dayAppts.map(appt => {
                                        const serviceCategory = (appt.services as any)?.service_categories
                                        const categoryColor = serviceCategory?.color || (Array.isArray(serviceCategory) ? serviceCategory[0]?.color : '#3B82F6')
                                        const petName = appt.pets?.name || 'Pet'
                                        const isPkg = appt.is_package || appt.package_credit_id
                                        const isSubSession = (appt as any).is_subscription_session
                                        const isProjected = Boolean(appt.is_projected_subscription)
                                        return (
                                            <div
                                                key={appt.id}
                                                className={`${styles.monthEventDot} ${isProjected ? styles.projectedEventDot : ''}`}
                                                style={{ borderLeftColor: isPkg ? (isSubSession ? '#10b981' : '#8b5cf6') : categoryColor }}
                                                title={`${isPkg ? (isSubSession ? '🔄 ' : '📦 ') : ''}${petName} - ${appt.services?.name}${isProjected ? ' (Mensalidade prevista)' : ''}`}
                                                onClick={(e) => {
                                                    e.stopPropagation()
                                                    handleOpenDetail(appt)
                                                }}
                                            >
                                                {isPkg && <span style={{ marginRight: '2px', fontSize: '0.7em' }}>{isSubSession ? '🔄' : '📦'}</span>}{petName}
                                            </div>
                                        )
                                    })}
                                </div>
                            )
                        })}
                    </div>
                </div>
            </div>
        )
    }

    return (
        <PlanGuard requiredModule="agenda">
            <div className={styles.container}>
                <div className={styles.header}>
                    <div className={styles.titleWrapper}>
                        <h1 className={styles.title}>📅 Agenda</h1>
                        <PageHelpModal topic="agenda" />
                    </div>
                    <div className={styles.actionGroup}>
                        <select className={styles.select} value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                            <option value="">Filtro...</option>
                            {Array.from(new Set(services.flatMap(s => {
                                const sc = (s as any).service_categories
                                const name = Array.isArray(sc) ? sc[0]?.name : sc?.name
                                return name ? [name] : []
                            }))).map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                        <div className={styles.actionButtonsRow}>
                            <button className={styles.actionButton} onClick={() => handleNewAppointment()}>+ Agendar</button>
                            {(!isVet || isAdmin) && <button className={styles.secondaryButton} onClick={() => setShowBlockModal(true)}>Bloquear</button>}
                            <button 
                                className={styles.secondaryButton} 
                                onClick={handleSendTomorrowReminders}
                                disabled={isSendingReminders}
                                title="Enviar lembretes via WhatsApp para os clientes com horário agendado para amanhã"
                            >
                                {isSendingReminders ? 'Enviando...' : '📢 Lembretes Amanhã'}
                            </button>
                        </div>
                    </div>
                </div>

                <div className={styles.toolbar}>
                    <div className={styles.viewToggle}>
                        <button className={viewMode === 'day' ? `${styles.viewBtn} ${styles.viewBtnActive}` : styles.viewBtn} onClick={() => setViewMode('day')}>Dia</button>
                        <button className={viewMode === 'week' ? `${styles.viewBtn} ${styles.viewBtnActive}` : styles.viewBtn} onClick={() => setViewMode('week')}>Semana</button>
                        <button className={viewMode === 'month' ? `${styles.viewBtn} ${styles.viewBtnActive}` : styles.viewBtn} onClick={() => setViewMode('month')}>Mês</button>
                    </div>

                    <div className={styles.legend}>
                        <div className={styles.legendItem}>
                            <div className={styles.legendColor} style={{ backgroundColor: '#3B82F6' }} />
                            <span>Banho e Tosa</span>
                        </div>
                        <div className={styles.legendItem}>
                            <div className={styles.legendColor} style={{ backgroundColor: '#F59E0B' }} />
                            <span>Hospedagem</span>
                        </div>
                        <div className={styles.legendItem}>
                            <div className={styles.legendColor} style={{ backgroundColor: '#10B981' }} />
                            <span>Creche</span>
                        </div>
                        <div className={styles.legendItem}>
                            <div className={styles.legendColor} style={{ backgroundColor: '#8B5CF6' }} />
                            <span>Consulta Vet</span>
                        </div>
                    </div>

                    <div className={styles.dateNav}>
                        <button
                            type="button"
                            className={styles.navBtn}
                            onClick={() => setSelectedDate(stepDateByViewMode(selectedDate, viewMode, -1))}
                            title={viewMode === 'month' ? 'Mês anterior' : viewMode === 'week' ? 'Semana anterior' : 'Dia anterior'}
                        >◀</button>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <DateInput
                                value={selectedDate}
                                onChange={setSelectedDate}
                                className={styles.dateInput}
                                style={{ color: selectedDate === todayStr ? 'var(--primary)' : 'inherit' }}
                            />
                            {selectedDate === todayStr ? (
                                <span className={styles.todayTag}>Hoje</span>
                            ) : (
                                <button
                                    type="button"
                                    className={styles.goTodayBtn}
                                    onClick={() => setSelectedDate(todayStr)}
                                >
                                    Hoje
                                </button>
                            )}
                        </div>
                        <button
                            type="button"
                            className={styles.navBtn}
                            onClick={() => setSelectedDate(stepDateByViewMode(selectedDate, viewMode, 1))}
                            title={viewMode === 'month' ? 'Próximo mês' : viewMode === 'week' ? 'Próxima semana' : 'Próximo dia'}
                        >▶</button>
                    </div>
                </div>

                {loading ? <div className={styles.loading}>Carregando agenda...</div> : (
                    <>
                        {viewMode === 'day' && renderDayView()}
                        {viewMode === 'week' && renderWeekView()}
                        {viewMode === 'month' && renderMonthView()}
                    </>
                )}

                {/* New Appointment Modal */}
                {showNewModal && (
                    <div className={styles.modalOverlay} onClick={() => setShowNewModal(false)}>
                        <div className={styles.modal} onClick={e => e.stopPropagation()}>
                            <h2 className={styles.modalTitle}>Novo Agendamento</h2>
                            <form action={createAction}>
                                <div className={styles.formGroup}>
                                    <label className={styles.label}>Pet *</label>
                                    <PetSearchSelect 
                                        name="petId"
                                        defaultValue={preSelectedPetId || ""}
                                        initialPets={pets as any}
                                        onSelect={(id) => {
                                            setPreSelectedPetId(id)
                                            validateScheduling(selectedDate, selectedServiceId, id)
                                        }}
                                        required
                                    />
                                </div>
                                <div className={styles.formGroup}>
                                    <label className={styles.label}>Serviço *</label>
                                    <select
                                        name="serviceId"
                                        className={styles.select}
                                        required
                                        value={selectedServiceId}
                                        onChange={(e) => {
                                            setSelectedServiceId(e.target.value)
                                            validateScheduling(selectedDate, e.target.value, preSelectedPetId || "")
                                        }}
                                    >
                                        <option value="" disabled>Selecione...</option>
                                        {Object.entries(services.reduce((acc, s) => {
                                            const sc = (s as any).service_categories
                                            const catName = Array.isArray(sc) ? sc[0]?.name : sc?.name
                                            const cat = catName || 'Outros'

                                            if (isVet && !isAdmin && cat !== 'Clínica Veterinária') return acc

                                            // Filter by Plan
                                            const planFeat = planFeatures || []
                                            if (cat === 'Banho e Tosa' && !planFeat.includes('banho_tosa')) return acc
                                            if (cat === 'Creche' && !planFeat.includes('creche')) return acc
                                            if (cat === 'Hospedagem' && !planFeat.includes('hospedagem')) return acc
                                            if (cat === 'Clínica Veterinária' && !planFeat.includes('clinica_vet')) return acc

                                            if (!acc[cat]) acc[cat] = []
                                            acc[cat].push(s)
                                            return acc
                                        }, {} as Record<string, typeof services>)).map(([category, catServices]) => (
                                            <optgroup key={category} label={category}>
                                                {catServices.map(s => (
                                                    <option key={s.id} value={s.id}>
                                                        {s.name} (R$ {s.base_price.toFixed(2)})
                                                    </option>
                                                ))}
                                            </optgroup>
                                        ))}
                                    </select>
                                    {/* Preset Category hidden field if needed for logic, but usually we just need serviceId */}
                                </div>

                                {(() => {
                                    const selectedService = services.find(s => s.id === selectedServiceId)
                                    const sc = (selectedService as any)?.service_categories
                                    const categoryName = Array.isArray(sc) ? sc[0]?.name : sc?.name
                                    const isHospedagem = categoryName === 'Hospedagem'

                                    if (isHospedagem) {
                                        return (
                                            <div className={styles.row}>
                                                <div className={styles.formGroup}>
                                                    <label className={styles.label}>Check-in *</label>
                                                    <DateInput
                                                        name="checkInDate"
                                                        value={selectedDate}
                                                        className={styles.input}
                                                        required
                                                        onChange={(val: string) => setSelectedDate(val)}
                                                    />
                                                </div>
                                                <div className={styles.formGroup}>
                                                    <label className={styles.label}>Check-out *</label>
                                                    <DateInput
                                                        name="checkOutDate"
                                                        value={new Date(new Date(selectedDate).getTime() + 86400000).toISOString().split('T')[0]}
                                                        className={styles.input}
                                                        required
                                                    />
                                                </div>
                                            </div>
                                        )
                                    }
                                    return null
                                })()}
                                {(() => {
                                    const selectedService = services.find(s => s.id === selectedServiceId)
                                    const sc = (selectedService as any)?.service_categories
                                    const categoryName = Array.isArray(sc) ? sc[0]?.name : sc?.name
                                    const isHospedagem = categoryName === 'Hospedagem'

                                    if (!isHospedagem) {
                                        return (
                                            <div className={styles.row}>
                                                <div className={styles.formGroup}>
                                                    <label className={styles.label}>Data *</label>
                                                    <DateInput
                                                        name="date"
                                                        value={selectedDate}
                                                        className={styles.input}
                                                        required
                                                        onChange={(val: string) => {
                                                            setSelectedDate(val)
                                                            validateScheduling(val, selectedServiceId, preSelectedPetId || "")
                                                        }}
                                                    />
                                                </div>
                                                <div className={styles.formGroup}>
                                                    <label className={styles.label}>Hora *</label>
                                                    <input name="time" type="time" className={styles.input} required defaultValue={selectedHourSlot ? `${selectedHourSlot}:00` : ''} />
                                                </div>
                                            </div>
                                        )
                                    }
                                    return null
                                })()}
                                {(() => {
                                    const selectedService = services.find(s => s.id === selectedServiceId)
                                    const sc = (selectedService as any)?.service_categories
                                    const categoryName = Array.isArray(sc) ? sc[0]?.name : sc?.name
                                    const isVetCategory = categoryName === 'Clínica Veterinária' || (categoryFilter === 'Clínica Veterinária' && !selectedServiceId)

                                    if (isVetCategory) {
                                        return (
                                            <div className={styles.formGroup}>
                                                <label className={styles.label}>🩺 Veterinário Responsável</label>
                                                <select name="veterinarianId" className={styles.select} defaultValue="">
                                                    <option value="">Selecione um veterinário...</option>
                                                    {vets.map((v: any) => (
                                                        <option key={v.id} value={v.id}>{v.name} (CRMV: {v.crmv})</option>
                                                    ))}
                                                </select>
                                            </div>
                                        )
                                    }
                                    return null
                                })()}

                                <div className={styles.formGroup}>
                                    <label className={styles.label}>Observações</label>
                                    <textarea name="notes" className={styles.textarea} rows={3} />
                                </div>

                                {bookingError && (
                                    <div style={{ color: '#ef4444', padding: '0.5rem', background: '#fee2e2', borderRadius: '4px', marginBottom: '1rem', fontSize: '0.9rem' }}>
                                        ⚠️ {bookingError}
                                    </div>
                                )}

                                <div className={styles.modalActions}>
                                    <button type="button" className={styles.cancelBtn} onClick={() => setShowNewModal(false)}>Cancelar</button>
                                    <button type="submit" className={styles.submitBtn} disabled={isCreatePending || !!bookingError}>Agendar</button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {/* Detail/Edit Modal */}
                {showDetailModal && selectedAppointment && (
                    <div className={styles.modalOverlay} onClick={() => setShowDetailModal(false)}>
                        <div className={styles.modal} onClick={e => e.stopPropagation()}>
                            <div className={styles.modalHeader}>
                                <h2 className={styles.modalTitle}>
                                    {selectedAppointment.is_projected_subscription
                                        ? 'Previsão de Mensalidade'
                                        : isEditing
                                            ? 'Editar Agendamento'
                                            : 'Detalhes do Agendamento'}
                                </h2>
                                {!isEditing && (
                                    <div className={styles.modalTools}>
                                        <button 
                                            type="button"
                                            onClick={() => handleOpenWhatsAppModal(selectedAppointment)}
                                            style={{
                                                padding: '0.4rem 0.8rem',
                                                borderRadius: '6px',
                                                border: '1px solid rgba(37, 211, 102, 0.4)',
                                                background: 'rgba(37, 211, 102, 0.12)',
                                                color: '#25D366',
                                                fontSize: '0.85rem',
                                                fontWeight: 700,
                                                cursor: 'pointer',
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: '4px'
                                            }}
                                        >
                                            💬 WhatsApp
                                        </button>
                                        {!selectedAppointment.is_projected_subscription && (
                                            <>
                                                <button className={styles.editBtnSmall} onClick={() => {
                                                    if (selectedAppointment) {
                                                        setSelectedServiceId(selectedAppointment.service_id || (selectedAppointment as any).services?.id || '');
                                                    }
                                                    setIsEditing(true);
                                                }}>✏️ Editar</button>
                                                <button className={styles.deleteBtnSmall} onClick={() => handleDelete()}>🗑️ Cancelar</button>
                                            </>
                                        )}
                                    </div>
                                )}
                            </div>

                            {isEditing && !selectedAppointment.is_projected_subscription ? (
                                <form action={updateAction} style={{ display: 'grid', gap: '1rem' }}>
                                    <input type="hidden" name="id" value={selectedAppointment.id} />
                                    
                                    <div className={styles.formGrid}>
                                        {(() => {
                                            const sc = (selectedAppointment?.services as any)?.service_categories
                                            const catName = Array.isArray(sc) ? sc[0]?.name : sc?.name
                                            const isHospedagem = catName === 'Hospedagem'

                                            if (isHospedagem) {
                                                return (
                                                    <div className={styles.dateTimeRow}>
                                                        <div className={styles.formGroup}>
                                                            <label className={styles.label}>Check-in *</label>
                                                            <DateInput
                                                                name="checkInDate"
                                                                defaultValue={selectedAppointment.check_in_date ? selectedAppointment.check_in_date.split('T')[0] : selectedAppointment.scheduled_at.split('T')[0]}
                                                                className={styles.input}
                                                                required
                                                            />
                                                        </div>
                                                        <div className={styles.formGroup}>
                                                            <label className={styles.label}>Check-out *</label>
                                                            <DateInput
                                                                name="checkOutDate"
                                                                defaultValue={selectedAppointment.check_out_date ? selectedAppointment.check_out_date.split('T')[0] : ''}
                                                                className={styles.input}
                                                                required
                                                            />
                                                        </div>
                                                    </div>
                                                )
                                            }

                                            return (
                                                <div className={styles.dateTimeRow}>
                                                    <div className={styles.formGroup}>
                                                        <label className={styles.label}>📅 Data</label>
                                                        <DateInput
                                                            name="date"
                                                            defaultValue={new Date(selectedAppointment.scheduled_at).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })}
                                                            className={styles.input}
                                                            required
                                                        />
                                                    </div>
                                                    <div className={styles.formGroup}>
                                                        <label className={styles.label}>🕐 Hora</label>
                                                        <input 
                                                            name="time" 
                                                            type="time" 
                                                            className={styles.input} 
                                                            required 
                                                            defaultValue={new Date(selectedAppointment.scheduled_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })} 
                                                        />
                                                    </div>
                                                </div>
                                            )
                                        })()}
                                    </div>

                                    <div className={styles.formGroup}>
                                        <label className={styles.label}>🛠️ Serviço</label>
                                        <select 
                                            name="serviceId" 
                                            className={styles.select} 
                                            value={selectedServiceId || selectedAppointment.service_id || (selectedAppointment as any).services?.id || ''}
                                            onChange={(e) => setSelectedServiceId(e.target.value)}
                                            required
                                        >
                                            {selectedAppointment && (selectedAppointment.service_id || (selectedAppointment as any).services?.id) && !services.some(s => s.id === (selectedAppointment.service_id || (selectedAppointment as any).services?.id)) && (
                                                <option value={selectedAppointment.service_id || (selectedAppointment as any).services?.id}>
                                                    {(selectedAppointment.services as any)?.name || 'Serviço Agendado'}
                                                </option>
                                            )}
                                            {services.map(s => <option key={s.id} value={s.id}>{s.name} - R$ {s.base_price.toFixed(2)}</option>)}
                                        </select>
                                    </div>

                                    {(() => {
                                        const selectedService = services.find(s => s.id === selectedServiceId)
                                        const sc = (selectedService as any)?.service_categories
                                        const categoryName = Array.isArray(sc) ? sc[0]?.name : sc?.name
                                        const isVetCategory = categoryName === 'Clínica Veterinária'

                                        if (isVetCategory) {
                                            return (
                                                <div className={styles.formGroup}>
                                                    <label className={styles.label}>🩺 Veterinário Responsável</label>
                                                    <select name="veterinarianId" className={styles.select} defaultValue={selectedAppointment.veterinarian_id || ""}>
                                                        <option value="">Selecione um veterinário...</option>
                                                        {vets.map((v: any) => (
                                                            <option key={v.id} value={v.id}>{v.name} (CRMV: {v.crmv})</option>
                                                        ))}
                                                    </select>
                                                </div>
                                            )
                                        }
                                        return null
                                    })()}

                                    <div className={styles.formGroup}>
                                        <label className={styles.label}>📝 Observações</label>
                                        <textarea 
                                            name="notes" 
                                            className={styles.textarea} 
                                            defaultValue={selectedAppointment.notes || ''} 
                                            rows={3}
                                            placeholder="Alguma observação importante?"
                                        />
                                    </div>

                                    <div className={styles.modalActions} style={{ marginTop: '1rem', borderTop: '1px solid var(--border)', paddingTop: '1.5rem' }}>
                                        <button 
                                            type="button" 
                                            className={styles.deleteBtn} 
                                            onClick={() => handleDelete(selectedAppointment)}
                                            style={{ marginRight: 'auto' }}
                                        >
                                            🗑️ Cancelar Agendamento
                                        </button>
                                        <button type="button" className={styles.cancelBtn} onClick={() => setIsEditing(false)}>Voltar</button>
                                        <button type="submit" className={styles.submitBtn} disabled={isUpdatePending}>
                                            {isUpdatePending ? 'Salvando...' : '💾 Salvar Alterações'}
                                        </button>
                                    </div>
                                </form>
                            ) : (
                                <div className={styles.detailContent}>
                                    <div className={styles.detailRow}>
                                        <strong>Pet:</strong> {selectedAppointment.pets?.name} ({selectedAppointment.pets?.species === 'cat' ? 'Gato' : 'Cão'})
                                    </div>
                                    <div className={styles.detailRow}>
                                        <strong>Serviço:</strong> {selectedAppointment.services?.name}
                                    </div>
                                    <div className={styles.detailRow}>
                                        <strong>Valor:</strong> R$ {(selectedAppointment.calculated_price ?? (selectedAppointment.services as any)?.base_price ?? 0).toFixed(2)}
                                    </div>
                                    <div className={styles.detailRow}>
                                        <strong>Data:</strong> {new Date(selectedAppointment.scheduled_at).toLocaleString('pt-BR')}
                                    </div>
                                    <div className={styles.detailRow}>
                                        <strong>Status:</strong> {getStatusLabel(selectedAppointment.status)}
                                    </div>
                                    {(() => {
                                        if (selectedAppointment.veterinarian_id) {
                                            const vet = vets.find((v: any) => v.id === selectedAppointment.veterinarian_id)
                                            if (vet) {
                                                return (
                                                    <div className={styles.detailRow}>
                                                        <strong>🩺 Veterinário:</strong> {vet.name} (CRMV: {vet.crmv})
                                                    </div>
                                                )
                                            }
                                        }
                                        return null
                                    })()}
                                    {selectedAppointment.notes && (
                                        <div className={styles.detailRow}>
                                            <strong>Notas:</strong> {selectedAppointment.notes}
                                        </div>
                                    )}

                                    {selectedAppointment.is_projected_subscription ? (
                                        <div style={{
                                            padding: '0.9rem 1rem',
                                            borderRadius: '10px',
                                            border: '1px dashed rgba(16, 185, 129, 0.45)',
                                            background: 'rgba(16, 185, 129, 0.08)',
                                            color: '#10b981',
                                            fontSize: '0.88rem',
                                            lineHeight: 1.5
                                        }}>
                                            🔄 <strong>Sessão prevista da mensalidade ativa</strong> ({selectedAppointment.session_number} de {selectedAppointment.total_sessions}).
                                            Este horário aparece automaticamente como previsão e será efetivado na agenda definitiva na virada do mês. Para alterar dias, horários ou pausar, acesse a aba <strong>Mensalidades</strong>.
                                        </div>
                                    ) : (
                                        <>
                                            {/* Checklist Section */}
                                            <div className={styles.checklistSection}>
                                                <h3>Checklist de Atendimento</h3>
                                                {currentChecklist.map((item, idx) => (
                                                    <div key={idx} className={styles.checklistItem}>
                                                        <input
                                                            type="checkbox"
                                                            checked={item.completed}
                                                            onChange={async (e) => {
                                                                const newList = [...currentChecklist]
                                                                newList[idx].completed = e.target.checked
                                                                newList[idx].completed_at = e.target.checked ? new Date().toISOString() : null
                                                                setCurrentChecklist(newList)
                                                                await updateChecklist(selectedAppointment.id, newList)
                                                                fetchData()
                                                            }}
                                                        />
                                                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                            <span style={{ textDecoration: item.completed ? 'line-through' : 'none', color: item.completed ? '#94a3b8' : 'inherit' }}>
                                                                {item.text}
                                                            </span>
                                                            {item.completed && item.completed_at && (
                                                                <span style={{ fontSize: '0.75rem', color: '#10b981' }}>
                                                                    Concluído às {new Date(item.completed_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>

                                            {/* Preferences Section */}
                                            {(selectedAppointment.services as any)?.service_categories?.name !== 'Clínica Veterinária' && (
                                                <div className={styles.preferencesParams}>
                                                    <h3>Preferências do Pet</h3>
                                                    <div className={styles.prefToggle}>
                                                        <label>
                                                            <input
                                                                type="checkbox"
                                                                checked={selectedAppointment.pets?.perfume_allowed}
                                                                onChange={async () => {
                                                                    const val = !selectedAppointment.pets?.perfume_allowed
                                                                    await updatePetPreferences(selectedAppointment.pets!.id, { perfume_allowed: val })
                                                                    fetchData()
                                                                }}
                                                            /> Perfume
                                                        </label>
                                                    </div>
                                                    <div className={styles.prefToggle}>
                                                        <label>
                                                            <input
                                                                type="checkbox"
                                                                checked={selectedAppointment.pets?.accessories_allowed}
                                                                onChange={async () => {
                                                                    const val = !selectedAppointment.pets?.accessories_allowed
                                                                    await updatePetPreferences(selectedAppointment.pets!.id, { accessories_allowed: val })
                                                                    fetchData()
                                                                }}
                                                            /> Acessórios/Laços
                                                        </label>
                                                    </div>
                                                </div>
                                            )}
                                        </>
                                    )}

                                    <div className={styles.detailActions}>
                                        {selectedAppointment.is_projected_subscription ? (
                                            <button
                                                type="button"
                                                className={styles.confirmBtn}
                                                onClick={() => {
                                                    setShowDetailModal(false)
                                                    router.push('/owner/mensalidades')
                                                }}
                                            >
                                                🔄 Gerenciar Mensalidade
                                            </button>
                                        ) : selectedAppointment.status === 'pending' && (
                                            <button className={styles.confirmBtn} onClick={async () => {
                                                setSelectedAppointment({ ...selectedAppointment, status: 'confirmed' })
                                                await updateAppointmentStatus(selectedAppointment.id, 'confirmed')
                                                fetchData()
                                            }}>Confirmar Agendamento</button>
                                        )}
                                        <button className={styles.closeBtn} onClick={() => setShowDetailModal(false)}>Fechar</button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Block Modal */}
                {showBlockModal && (
                    <div className={styles.modalOverlay} onClick={() => setShowBlockModal(false)}>
                        <div className={styles.modal} onClick={e => e.stopPropagation()}>
                            <h2 className={styles.modalTitle}>Novo Bloqueio</h2>
                            <form action={blockAction}>
                                <div className={styles.formGroup}>
                                    <label className={styles.label}>Motivo</label>
                                    <input name="reason" className={styles.input} required placeholder="Ex: Almoço, Feriado..." />
                                </div>
                                <div className={styles.row}>
                                    <div className={styles.formGroup}>
                                        <label className={styles.label}>Início</label>
                                        <input name="start_at" type="datetime-local" className={styles.input} required defaultValue={`${selectedDate}T08:00`} />
                                    </div>
                                    <div className={styles.formGroup}>
                                        <label className={styles.label}>Fim</label>
                                        <input name="end_at" type="datetime-local" className={styles.input} required defaultValue={`${selectedDate}T18:00`} />
                                    </div>
                                </div>

                                <div className={styles.formGroup} style={{ marginTop: '1rem', padding: '1rem', border: '1px solid var(--card-border)', borderRadius: '8px', background: 'var(--bg-primary)' }}>
                                    <label className={styles.label} style={{ marginBottom: '0.8rem', display: 'block', color: 'var(--text-primary)' }}>Restrição de Espécie (Opcional)</label>
                                    <div style={{ display: 'flex', gap: '1.5rem', marginBottom: '1.5rem' }}>
                                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.95rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                                            <input type="checkbox" name="allowed_species[]" value="dog" style={{ accentColor: 'var(--primary)', width: '18px', height: '18px' }} /> 🐶 Permitir Cães
                                        </label>
                                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.95rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                                            <input type="checkbox" name="allowed_species[]" value="cat" style={{ accentColor: 'var(--primary)', width: '18px', height: '18px' }} /> 🐱 Permitir Gatos
                                        </label>
                                    </div>

                                    <label className={styles.label} style={{ marginBottom: '0.8rem', display: 'block', color: 'var(--text-primary)' }}>Bloquear Categorias Específicas (Opcional)</label>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem' }}>
                                        {categories.map(cat => (
                                            <label key={cat.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                                                <input type="checkbox" name="blocked_categories[]" value={cat.id} style={{ accentColor: '#ef4444', width: '16px', height: '16px' }} />
                                                {cat.icon} {cat.name}
                                            </label>
                                        ))}
                                    </div>

                                    <small style={{ display: 'block', marginTop: '1rem', color: 'var(--text-muted)', fontSize: '0.8rem', fontStyle: 'italic' }}>
                                        ℹ️ Se nada for selecionado acima, bloqueia TUDO. Se selecionar categorias, bloqueia APENAS elas.
                                    </small>
                                </div>


                                <div className={styles.modalActions}>
                                    <button type="button" className={styles.cancelBtn} onClick={() => setShowBlockModal(false)}>Cancelar</button>
                                    <button type="submit" className={styles.submitBtn} disabled={isBlockPending}>
                                        {isBlockPending ? 'Bloqueando...' : 'Bloquear'}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
                }
                {showConsultationModal && selectedConsultation && (
                    <ConsultationModal
                        consultation={selectedConsultation}
                        onClose={() => {
                            setShowConsultationModal(false)
                            fetchData()
                        }}
                        onSave={() => fetchData()}
                    />
                )}

                {showNFModal && selectedAppointment && (
                    <EmitirNFModal
                        tipo="nfse"
                        origemTipo="atendimento"
                        refId={selectedAppointment.id}
                        total_amount={selectedAppointment.final_price || selectedAppointment.calculated_price || 0}
                        tutor={selectedAppointment.pets?.customers ? {
                            nome: selectedAppointment.pets.customers.name,
                            cpf: (selectedAppointment.pets.customers as any).cpf_cnpj,
                            email: (selectedAppointment.pets.customers as any).email,
                            endereco: {
                             logradouro: (selectedAppointment.pets.customers as any).address || '',
                             bairro: (selectedAppointment.pets.customers as any).neighborhood || '',
                             codigo_municipio: (selectedAppointment.pets.customers as any).city || ''
                            }
                        } : undefined}
                        servico={{
                            descricao: selectedAppointment.services?.name || 'Serviço Veterinário/Pet',
                            valor: selectedAppointment.final_price || selectedAppointment.calculated_price || 0,
                            codigo: (selectedAppointment.services as any)?.service_categories?.name === 'Clínica Veterinária' ? '0701' : '0508'
                        }}
                        onClose={() => setShowNFModal(false)}
                        onSuccess={() => {
                            setShowNFModal(false)
                            fetchData()
                        }}
                    />
                )}

                {selectedAppointment && selectedAppointment.status === 'in_progress' && !isEditing && !showDetailModal && (selectedAppointment.services as any)?.service_categories?.name !== 'Clínica Veterinária' && (
                    <ServiceExecutionModal
                        appointment={selectedAppointment as any}
                        onClose={() => setSelectedAppointment(null)}
                        onSave={() => fetchData()}
                    />
                )}

                <ConfirmationModal
                    isOpen={confirmModal.isOpen}
                    title={confirmModal.title}
                    message={confirmModal.message}
                    confirmLabel={confirmModal.confirmLabel}
                    cancelLabel={confirmModal.cancelLabel}
                    confirmColor={confirmModal.confirmColor}
                    type={confirmModal.type}
                    onConfirm={confirmModal.onConfirm}
                    onCancel={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
                />

                <SendWhatsAppModal
                    isOpen={whatsAppModalOpen}
                    onClose={() => setWhatsAppModalOpen(false)}
                    recipient={whatsAppRecipient}
                />
            </div>
        </PlanGuard>
    )
}

export default function AgendaPage() {
    return (
        <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center' }}>Carregando agenda...</div>}>
            <AgendaContent />
        </Suspense>
    )
}
