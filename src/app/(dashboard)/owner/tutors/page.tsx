'use client'

import { useState, useEffect, useCallback, useActionState } from 'react'
import Link from 'next/link'
import styles from './page.module.css'
import { createClient } from '@/lib/supabase/client'
import { createTutor, updateTutor, deleteTutor, checkDuplicateTutor, getTutorDeletionSummary } from '@/app/actions/tutor'
import PlanGuard from '@/components/modules/PlanGuard'
import { maskPhone, maskCPF, maskCNPJ, maskCEP } from '@/utils/masks'
import DateInput from '@/components/ui/DateInput'
import { X } from 'lucide-react'
import PageHelpModal from '@/components/ui/PageHelpModal'
import Pagination from '@/components/ui/Pagination'
import SendWhatsAppModal, { WhatsAppRecipient } from '@/components/SendWhatsAppModal'
import { getBestWhatsAppPhone } from '@/utils/formatters'
import { TutorDuplicateMatch } from '@/utils/tutor-duplicates'

import { useDebounce } from '@/hooks/useDebounce'


interface Customer {
    id: string
    name: string
    email: string | null
    phone_1: string | null
    phone_2: string | null
    cep: string | null
    address: string | null
    neighborhood: string | null
    city: string | null
    cpf_cnpj: string | null
    instagram: string | null
    birth_date: string | null
    physical_file_number: string | null
    user_id: string | null
    created_at: string
    pets?: { name: string }[]
}

const initialState = {
    message: '',
    success: false
}

export default function TutorsPage() {
    const supabase = createClient()
    const [tutors, setTutors] = useState<Customer[]>([])
    const [loading, setLoading] = useState(true)
    const [showModal, setShowModal] = useState(false)
    const [selectedTutor, setSelectedTutor] = useState<Customer | null>(null)
    const [searchTerm, setSearchTerm] = useState('');
    const debouncedSearchTerm = useDebounce(searchTerm, 500);
    const [cashbacks, setCashbacks] = useState<Record<string, number>>({});
    const [phone, setPhone] = useState('')
    const [phone2, setPhone2] = useState('')
    const [cep, setCep] = useState('')
    const [cpfCnpj, setCpfCnpj] = useState('')
    const [hasCashbackModule, setHasCashbackModule] = useState(false)

    // Prevenção de duplicidade e exclusão segura
    const [duplicateMatches, setDuplicateMatches] = useState<TutorDuplicateMatch[]>([])
    const [checkingDuplicates, setCheckingDuplicates] = useState(false)
    const [confirmDuplicate, setConfirmDuplicate] = useState(false)
    const [isDeleting, setIsDeleting] = useState(false)

    // Pagination & Sorting state
    const [currentPage, setCurrentPage] = useState(1)
    const [pageSize, setPageSize] = useState(20)
    const [totalCount, setTotalCount] = useState(0)
    const [sortBy, setSortBy] = useState<'file_asc' | 'file_desc' | 'name_asc' | 'name_desc'>('file_asc')

    // Modal de envio manual de WhatsApp
    const [whatsAppModalOpen, setWhatsAppModalOpen] = useState(false)
    const [whatsAppRecipient, setWhatsAppRecipient] = useState<WhatsAppRecipient | null>(null)

    const handleOpenWhatsAppModal = (tutor: Customer) => {
        const petNames = tutor.pets?.map(p => p.name).join(', ') || ''
        setWhatsAppRecipient({
            name: tutor.name,
            phone: getBestWhatsAppPhone(tutor.phone_1, tutor.phone_2),
            petName: petNames || undefined,
            customerId: tutor.id
        })
        setWhatsAppModalOpen(true)
    }

    // Reset to page 1 on filter changes
    useEffect(() => {
        setCurrentPage(1)
    }, [debouncedSearchTerm, sortBy, pageSize])

    // Form fields state for persistence
    const [name, setName] = useState('')
    const [physicalFileNumber, setPhysicalFileNumber] = useState('')
    const [email, setEmail] = useState('')
    const [address, setAddress] = useState('')
    const [neighborhood, setNeighborhood] = useState('')
    const [city, setCity] = useState('')
    const [instagram, setInstagram] = useState('')
    const [birthDate, setBirthDate] = useState<string | undefined>(undefined)

    // Detectar parâmetros de URL para pré-preenchimento e abertura de modal (Secretária IA)
    useEffect(() => {
        if (typeof window !== 'undefined') {
            const params = new URLSearchParams(window.location.search)
            const isNew = params.get('new') === 'true'
            const paramName = params.get('name')
            const paramCpf = params.get('cpf')
            const paramPhone = params.get('phone')

            if (isNew || paramName || paramCpf || paramPhone) {
                setSelectedTutor(null)
                setName(paramName || '')
                setPhysicalFileNumber('')
                setEmail('')
                setPhone(paramPhone ? maskPhone(paramPhone) : '')
                setPhone2('')
                setCep('')
                setCpfCnpj(paramCpf ? maskCPF(paramCpf) : '')
                setAddress('')
                setNeighborhood('')
                setCity('')
                setInstagram('')
                setBirthDate(undefined)
                setShowModal(true)

                // Limpa os parâmetros de busca da URL para manter a barra limpa
                const newUrl = window.location.pathname
                window.history.replaceState({}, '', newUrl)
            }
        }
    }, [])

    const handleCepChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = maskCEP(e.target.value)
        setCep(value)

        const cleanCep = value.replace(/\D/g, '')
        if (cleanCep.length === 8) {
            try {
                const res = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`)
                const data = await res.json()
                if (!data.erro) {
                    setAddress(data.logradouro || '')
                    setNeighborhood(data.bairro || '')
                    setCity(data.localidade ? `${data.localidade} - ${data.uf}` : '')
                }
            } catch (err) {
                console.error('Erro ao buscar CEP:', err)
            }
        }
    }

    // Server Action States
    const [createState, createAction, isCreatePending] = useActionState(createTutor, initialState)
    const [updateState, updateAction, isUpdatePending] = useActionState(updateTutor, initialState)

    // Derived state for feedback handling
    const isPending = isCreatePending || isUpdatePending

    const fetchTutors = useCallback(async (isInitial = false) => {
        try {
            if (isInitial) setLoading(true)
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) return

            const { data: profile } = await supabase
                .from('profiles')
                .select('org_id, role')
                .eq('id', user.id)
                .single()

            if (!profile?.org_id) return

            // Check plan features
            if (profile.role === 'superadmin') {
                setHasCashbackModule(true)
            } else {
                const { data: org } = await supabase
                    .from('organizations')
                    .select('saas_plans(features)')
                    .eq('id', profile.org_id)
                    .single()
                
                if (org?.saas_plans) {
                    const features = (org.saas_plans as any).features || []
                    setHasCashbackModule(features.includes('cashback'))
                } else {
                    setHasCashbackModule(true) // Legacy fallback
                }
            }

            let query = supabase
                .from('customers')
                .select('*, pets(name)', { count: 'exact' })
                .eq('org_id', profile.org_id)

            if (debouncedSearchTerm) {
                const cleanTerm = debouncedSearchTerm.replace(/[(),]/g, ' ').trim()
                const digitsOnly = debouncedSearchTerm.replace(/\D/g, '')
                const filters = [
                    `name.ilike.%${cleanTerm}%`,
                    `email.ilike.%${cleanTerm}%`,
                    `phone_1.ilike.%${cleanTerm}%`,
                    `phone_2.ilike.%${cleanTerm}%`,
                    `cpf_cnpj.ilike.%${cleanTerm}%`,
                    `physical_file_number.ilike.%${cleanTerm}%`
                ]
                if (digitsOnly.length >= 4 && digitsOnly !== cleanTerm) {
                    filters.push(`phone_1.ilike.%${digitsOnly}%`)
                    filters.push(`phone_2.ilike.%${digitsOnly}%`)
                    filters.push(`cpf_cnpj.ilike.%${digitsOnly}%`)
                }
                query = query.or(filters.join(','))
            }

            // Busca os tutores (com limite para permitir ordenação natural de números mistos em fichas como '65 B12' vs '602')
            const { data, error } = await query.limit(5000)

            if (error) throw error
            if (data) {
                const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' })

                const sorted = [...data].sort((a: Customer, b: Customer) => {
                    if (sortBy === 'file_asc' || sortBy === 'file_desc') {
                        const aVal = (a.physical_file_number || '').trim()
                        const bVal = (b.physical_file_number || '').trim()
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

                setTotalCount(sorted.length)

                // Paginação no array ordenado naturalmente
                const from = (currentPage - 1) * pageSize
                const to = from + pageSize
                const paginatedData = sorted.slice(from, to)

                setTutors(paginatedData)
                // Fetch cashbacks for these tutors
                const tutorIds = paginatedData.map((t: Customer) => t.id)
                if (tutorIds.length > 0) {
                    const { data: cbData, error: cbError } = await supabase
                        .from('cashbacks')
                        .select('tutor_id, balance')
                        .in('tutor_id', tutorIds)
                    if (!cbError && cbData) {
                        const map: Record<string, number> = {}
                        cbData.forEach((c: any) => {
                            map[c.tutor_id] = Number(c.balance)
                        })
                        setCashbacks(map)
                    }
                }
            }
        } catch (error) {
            console.error('Erro ao buscar tutores:', error)
        } finally {
            if (isInitial) setLoading(false)
        }
    }, [debouncedSearchTerm, currentPage, pageSize, sortBy])

    useEffect(() => {
        fetchTutors(tutors.length === 0)
    }, [fetchTutors])

    useEffect(() => {
        if (!showModal) {
            // Reset form fields only when modal closes
            if (!createState.success && !updateState.success && (name || email || phone)) {
                // Keep values if it's an error? No, usually we reset when CLOSING.
                // If it's an error, the modal STAYS OPEN, so values are kept.
            }
            
            // If the user closed it manually, we reset for the next time
            setName('')
            setPhysicalFileNumber('')
            setEmail('')
            setAddress('')
            setNeighborhood('')
            setCity('')
            setInstagram('')
            setBirthDate(undefined)
            setPhone('')
            setPhone2('')
            setCep('')
            setCpfCnpj('')
            setDuplicateMatches([])
            setConfirmDuplicate(false)
            setCheckingDuplicates(false)
        }
    }, [showModal])

    // Verificação em tempo real de possível cadastro duplicado
    useEffect(() => {
        if (!showModal) return

        const trimmedName = name.trim()
        const cleanPhone1 = phone.replace(/\D/g, '')
        const cleanPhone2 = phone2.replace(/\D/g, '')
        const cleanCpf = cpfCnpj.replace(/\D/g, '')
        const trimmedFile = physicalFileNumber.trim()

        if (trimmedName.length < 3 && cleanPhone1.length < 8 && cleanPhone2.length < 8 && cleanCpf.length < 11 && trimmedFile.length < 1) {
            setDuplicateMatches([])
            setCheckingDuplicates(false)
            return
        }

        let cancelled = false
        setConfirmDuplicate(false)
        const timer = setTimeout(async () => {
            setCheckingDuplicates(true)
            const res = await checkDuplicateTutor({
                name: trimmedName,
                phone,
                phone_2: phone2,
                cpf_cnpj: cpfCnpj,
                physical_file_number: trimmedFile,
                excludeId: selectedTutor?.id || null
            })
            if (!cancelled) {
                setDuplicateMatches(res.success ? res.matches : [])
                setCheckingDuplicates(false)
            }
        }, 400)

        return () => {
            cancelled = true
            clearTimeout(timer)
        }
    }, [showModal, name, phone, phone2, cpfCnpj, physicalFileNumber, selectedTutor?.id])

    // Success/Error Handling
    useEffect(() => {
        if (createState.success) {
            setShowModal(false)
            fetchTutors()
            alert(createState.message)
            // Reset state logically by unmounting/remounting logic or just ignoring old state
        } else if (createState.message) {
            alert(createState.message)
        }
    }, [createState, fetchTutors])

    useEffect(() => {
        if (updateState.success) {
            setShowModal(false)
            setSelectedTutor(null)
            fetchTutors()
            alert(updateState.message)
        } else if (updateState.message) {
            alert(updateState.message)
        }
    }, [updateState, fetchTutors])

    const handleRowClick = (tutor: Customer) => {
        setSelectedTutor(tutor)
        setPhone(maskPhone(tutor.phone_1 || ''))
        setPhone2(maskPhone(tutor.phone_2 || ''))
        setCep(maskCEP(tutor.cep || ''))
        setCpfCnpj(tutor.cpf_cnpj || '')
        setName(tutor.name || '')
        setPhysicalFileNumber(tutor.physical_file_number || '')
        setEmail(tutor.email || '')
        setAddress(tutor.address || '')
        setNeighborhood(tutor.neighborhood || '')
        setCity(tutor.city || '')
        setInstagram(tutor.instagram || '')
        setBirthDate(tutor.birth_date || undefined)
        setDuplicateMatches([])
        setConfirmDuplicate(false)
        setShowModal(true)
    }


    const handleNewTutor = () => {
        setSelectedTutor(null)
        setPhone('')
        setPhone2('')
        setCep('')
        setCpfCnpj('')
        setName('')
        setPhysicalFileNumber('')
        setEmail('')
        setAddress('')
        setNeighborhood('')
        setCity('')
        setInstagram('')
        setBirthDate(undefined)
        setDuplicateMatches([])
        setConfirmDuplicate(false)
        setShowModal(true)
    }


    const handleDelete = async () => {
        if (!selectedTutor || isDeleting) return

        setIsDeleting(true)
        try {
            const summary = await getTutorDeletionSummary(selectedTutor.id)
            const links: string[] = []
            if (summary.petsCount > 0) {
                const namesPreview = summary.petNames.slice(0, 5).join(', ')
                links.push(`• ${summary.petsCount} pet(s) cadastrado(s)${namesPreview ? ` (${namesPreview})` : ''}`)
            }
            if (summary.appointmentsCount > 0) {
                links.push(`• ${summary.appointmentsCount} agendamento(s) / atendimento(s)`)
            }
            if (summary.packagesCount > 0) {
                links.push(`• ${summary.packagesCount} pacote(s) / mensalidade(s)`)
            }

            const confirmMsg = links.length > 0
                ? `Atenção! O tutor "${selectedTutor.name}" possui os seguintes vínculos que também serão excluídos permanentemente:\n\n${links.join('\n')}\n\nDeseja realmente excluir este tutor e todos esses registros? Esta ação não pode ser desfeita.`
                : `Tem certeza que deseja excluir o tutor "${selectedTutor.name}"? Esta ação não pode ser desfeita.`

            if (!confirm(confirmMsg)) return

            const res = await deleteTutor(selectedTutor.id)
            if (res.success) {
                alert(res.message)
                setShowModal(false)
                setSelectedTutor(null)
                fetchTutors()
            } else {
                alert(res.message)
            }
        } finally {
            setIsDeleting(false)
        }
    }

    if (loading) {
        return (
            <div className={styles.container} style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
                <div style={{ fontSize: '1.2rem', color: '#666' }}>Carregando tutores...</div>
            </div>
        )
    }

    return (
        <PlanGuard requiredModule="tutores">
            <div className={styles.container}>
                <div className={styles.header}>
                    <div>
                        <Link href="/owner" className={styles.backLink}>← Voltar</Link>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <h1 className={styles.title}>👤 Gestão de Tutores</h1>
                            <PageHelpModal topic="tutors" />
                        </div>
                        <p className={styles.subtitle}>Cadastre e gerencie os clientes do pet shop</p>
                    </div>
                    <button className={styles.addButton} onClick={handleNewTutor}>
                        + Novo Tutor
                    </button>
                </div>

                <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <input
                        type="text"
                        placeholder="🔍 Buscar tutor por nome, CPF, email, telefone ou nº da ficha..."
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
                        <option value="name_asc">🔤 Nome do Tutor (A - Z)</option>
                        <option value="name_desc">🔤 Nome do Tutor (Z - A)</option>
                    </select>
                </div>

                <Pagination
                    currentPage={currentPage}
                    totalPages={Math.ceil(totalCount / pageSize)}
                    totalCount={totalCount}
                    pageSize={pageSize}
                    onPageChange={(p) => setCurrentPage(p)}
                    onPageSizeChange={(s) => setPageSize(s)}
                    itemLabel="tutores"
                />

                <div className={styles.tableContainer}>
                    <table className={styles.table}>
                        <thead>
                            <tr>
                                <th>Tutor</th>
                                <th>Ficha Física</th>
                                <th>Contato</th>
                                <th>Endereço</th>
                                <th>Portal</th>
                                {hasCashbackModule && <th>Cashback</th>}
                                <th>Desde</th>
                            </tr>
                        </thead>
                        <tbody>
                            {tutors.map(tutor => (
                                <tr key={tutor.id} onClick={() => handleRowClick(tutor)} style={{ cursor: 'pointer' }}>
                                    <td>
                                        <div className={styles.userInfo}>
                                            <div className={styles.avatar}>
                                                {tutor.name.charAt(0).toUpperCase()}
                                            </div>
                                             <div>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                                    <span className={styles.userName}>{tutor.name}</span>
                                                    {(tutor.phone_1 || tutor.phone_2) && (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation()
                                                                handleOpenWhatsAppModal(tutor)
                                                            }}
                                                            title="Enviar Mensagem via WhatsApp ao Tutor"
                                                            style={{ 
                                                                display: 'flex', 
                                                                alignItems: 'center',
                                                                background: 'none',
                                                                border: 'none',
                                                                cursor: 'pointer',
                                                                padding: '2px',
                                                                transition: 'transform 0.2s',
                                                            }}
                                                            onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.2)')}
                                                            onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
                                                        >
                                                            <svg 
                                                                viewBox="0 0 24 24" 
                                                                width="18" 
                                                                height="18" 
                                                                fill="#25D366"
                                                                xmlns="http://www.w3.org/2000/svg"
                                                            >
                                                                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.438 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                                                            </svg>
                                                        </button>
                                                    )}
                                                </div>
                                                <div className={styles.petTags}>
                                                    {tutor.pets?.map((pet, idx) => (
                                                        <span key={idx} className={styles.petTag}>🐾 {pet.name}</span>
                                                    ))}
                                                    {(!tutor.pets || tutor.pets.length === 0) && (
                                                        <span className={styles.noPets}>Sem pets</span>
                                                    )}
                                                </div>
                                                {tutor.instagram && <span style={{ fontSize: '0.8rem', color: '#ec4899', display: 'block', marginTop: '2px' }}>@{tutor.instagram.replace('@', '')}</span>}
                                            </div>
                                        </div>
                                    </td>
                                    <td>
                                        <div style={{ fontWeight: 700, color: 'var(--color-primary)', fontSize: '1.1rem', background: 'rgba(240, 140, 152, 0.1)', padding: '4px 10px', borderRadius: '6px', textAlign: 'center', border: '1px dashed var(--color-primary)' }}>
                                            {tutor.physical_file_number || '-'}
                                        </div>
                                    </td>
                                    <td>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                                            <span style={{ fontSize: '0.9rem' }}>📞 {tutor.phone_1}</span>
                                            <span className={styles.userEmail}>✉️ {tutor.email}</span>
                                            {tutor.birth_date && (
                                                <span style={{ fontSize: '0.8rem', color: '#64748b' }}>🎂 {new Date(tutor.birth_date + 'T12:00:00').toLocaleDateString('pt-BR')}</span>
                                            )}
                                        </div>
                                    </td>
                                    <td>
                                        <div style={{ fontSize: '0.9rem', color: '#475569' }}>
                                            {tutor.address && <div>{tutor.address}</div>}
                                            {(tutor.neighborhood || tutor.city) && (
                                                <div style={{ fontSize: '0.8rem' }}>
                                                    {tutor.neighborhood}{tutor.neighborhood && tutor.city ? ' - ' : ''}{tutor.city}
                                                </div>
                                            )}
                                            {!tutor.address && !tutor.neighborhood && !tutor.city && '-'}
                                        </div>
                                    </td>
                                    <td>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                            {tutor.user_id ? (
                                                <span style={{ color: '#2ecc71', fontSize: '1.2rem' }} title="Com acesso ao portal">✅</span>
                                            ) : (
                                                <span style={{ color: '#cbd5e1', fontSize: '1.2rem' }} title="Sem acesso ao portal">⚪</span>
                                            )}
                                            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                                                {tutor.user_id ? 'Ativo' : 'Inativo'}
                                            </span>
                                        </div>
                                    </td>
                                    {hasCashbackModule && (
                                        <td>
                                            <div style={{ fontWeight: 600, color: 'var(--color-navy)' }}>
                                                {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cashbacks[tutor.id] || 0)}
                                            </div>
                                        </td>
                                    )}
                                    <td>
                                        {new Date(tutor.created_at).toLocaleDateString('pt-BR')}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {tutors.length === 0 && (
                        <p style={{ textAlign: 'center', padding: '3rem', color: '#666' }}>Nenhum tutor cadastrado.</p>
                    )}
                </div>

                <Pagination
                    currentPage={currentPage}
                    totalPages={Math.ceil(totalCount / pageSize)}
                    totalCount={totalCount}
                    pageSize={pageSize}
                    onPageChange={(p) => setCurrentPage(p)}
                    onPageSizeChange={(s) => setPageSize(s)}
                    itemLabel="tutores"
                />

                {showModal && (
                    <div className={styles.modalOverlay} onClick={() => setShowModal(false)}>
                        <div className={styles.modal} onClick={e => e.stopPropagation()}>
                            <button onClick={() => setShowModal(false)} className={styles.closeBtn}>
                                <X size={24} />
                            </button>
                            <h2 style={{ marginBottom: '1.5rem' }}>
                                {selectedTutor ? 'Editar Tutor' : 'Cadastrar Novo Tutor'}
                            </h2>

                            <form action={selectedTutor ? updateAction : createAction}>
                                {selectedTutor && <input type="hidden" name="id" value={selectedTutor.id} />}
                                <input type="hidden" name="confirmDuplicate" value={confirmDuplicate ? 'true' : 'false'} />

                                 <div className={styles.formGrid}>
                                    <div className={`${styles.formGroup} ${styles.fullWidth}`}>
                                        <label htmlFor="name" className={styles.label}>Nome Completo *</label>
                                        <input
                                            id="name" name="name" type="text" className={styles.input} required
                                            placeholder="Ex: Maria Souza"
                                            value={name}
                                            onChange={e => setName(e.target.value)}
                                        />
                                    </div>

                                    <div className={styles.formGroup}>
                                        <label htmlFor="physical_file_number" className={styles.label}>Nº Ficha Física</label>
                                        <input
                                            id="physical_file_number" name="physical_file_number" type="text" className={styles.input}
                                            placeholder="Ex: 1234"
                                            value={physicalFileNumber}
                                            onChange={e => setPhysicalFileNumber(e.target.value)}
                                        />
                                    </div>

                                    <div className={styles.formGroup}>
                                        <label htmlFor="email" className={styles.label}>Email (Opcional p/ Portal)</label>
                                        <input
                                            id="email" name="email" type="email" className={styles.input}
                                            placeholder="maria@email.com"
                                            value={email}
                                            onChange={e => setEmail(e.target.value)}
                                        />
                                    </div>

                                    <div className={styles.formGroup}>
                                        <label htmlFor="password" className={styles.label}>
                                            {selectedTutor ? 'Alterar Senha de Acesso' : 'Senha de Acesso (Opcional)'}
                                        </label>
                                        <input
                                            id="password" name="password" type="password" className={styles.input}
                                            placeholder={selectedTutor ? "Deixe em branco para não alterar" : "****** (P/ portal do tutor)"}
                                            minLength={6}
                                            autoComplete="new-password"
                                        />
                                        {selectedTutor && !selectedTutor.user_id && (
                                            <small style={{ color: 'var(--color-coral)', fontSize: '0.75rem' }}>
                                                ⚠️ Este tutor ainda não tem acesso ao portal. Defina uma senha para criar o acesso.
                                            </small>
                                        )}
                                    </div>

                                    <div className={styles.formGroup}>
                                        <label htmlFor="phone" className={styles.label}>Telefone Principal *</label>
                                        <input
                                            id="phone" name="phone" type="tel" className={styles.input} required
                                            placeholder="(11) 99999-9999"
                                            value={phone}
                                            onChange={(e) => setPhone(maskPhone(e.target.value))}
                                            maxLength={15}
                                        />
                                    </div>
                                    <div className={styles.formGroup}>
                                        <label htmlFor="phone_2" className={styles.label}>Segundo Telefone (Opcional)</label>
                                        <input
                                            id="phone_2" name="phone_2" type="tel" className={styles.input}
                                            placeholder="(11) 99999-9999"
                                            value={phone2}
                                            onChange={(e) => setPhone2(maskPhone(e.target.value))}
                                            maxLength={15}
                                        />
                                    </div>
                                    <div className={styles.formGroup}>
                                        <label htmlFor="cpf_cnpj" className={styles.label}>CPF ou CNPJ</label>
                                        <input
                                            id="cpf_cnpj" name="cpf_cnpj" type="text" className={styles.input}
                                            placeholder="000.000.000-00"
                                            value={cpfCnpj}
                                            onChange={(e) => {
                                                const val = e.target.value.replace(/\D/g, "")
                                                if (val.length <= 11) setCpfCnpj(maskCPF(val))
                                                else setCpfCnpj(maskCNPJ(val))
                                            }}
                                            maxLength={18}
                                        />
                                    </div>
                                    <div className={styles.formGroup}>
                                        <label htmlFor="birthDate" className={styles.label}>Data de Nascimento</label>
                                        <DateInput
                                            name="birthDate"
                                            className={styles.input}
                                            value={birthDate}
                                            onChange={setBirthDate}
                                        />
                                    </div>
                                    <div className={styles.formGroup}>
                                        <label htmlFor="cep" className={styles.label}>CEP</label>
                                        <input
                                            id="cep" name="cep" type="text" className={styles.input}
                                            placeholder="00000-000"
                                            value={cep}
                                            onChange={handleCepChange}
                                            maxLength={9}
                                        />
                                    </div>

                                    <div className={`${styles.formGroup} ${styles.fullWidth}`}>
                                        <label htmlFor="address" className={styles.label}>Endereço</label>
                                        <input
                                            id="address" name="address" type="text" className={styles.input}
                                            placeholder="Rua das Flores, 123"
                                            value={address}
                                            onChange={e => setAddress(e.target.value)}
                                        />
                                    </div>

                                    <div className={styles.formGroup}>
                                        <label htmlFor="neighborhood" className={styles.label}>Bairro</label>
                                        <input
                                            id="neighborhood" name="neighborhood" type="text" className={styles.input}
                                            value={neighborhood}
                                            onChange={e => setNeighborhood(e.target.value)}
                                        />
                                    </div>
                                    <div className={styles.formGroup}>
                                        <label htmlFor="city" className={styles.label}>Cidade</label>
                                        <input
                                            id="city" name="city" type="text" className={styles.input} 
                                            value={city}
                                            onChange={e => setCity(e.target.value)}
                                        />
                                    </div>

                                    <div className={`${styles.formGroup} ${styles.fullWidth}`}>
                                        <label htmlFor="instagram" className={styles.label}>Instagram</label>
                                        <input
                                            id="instagram" name="instagram" type="text" className={styles.input}
                                            placeholder="@usuario"
                                            value={instagram}
                                            onChange={e => setInstagram(e.target.value)}
                                        />
                                    </div>
                                </div>

                                <div className={styles.modalActions} style={{ flexDirection: 'column', gap: '1rem', alignItems: 'stretch' }}>
                                    {checkingDuplicates && (
                                        <div style={{ fontSize: '0.82rem', color: '#64748b' }}>
                                            🔎 Verificando possíveis cadastros duplicados...
                                        </div>
                                    )}

                                    {duplicateMatches.length > 0 && (() => {
                                        const hasBlocking = duplicateMatches.some(m => m.isBlocking)
                                        const hasConfirmable = duplicateMatches.some(m => m.requiresConfirmation)
                                        return (
                                            <div style={{
                                                padding: '0.9rem 1rem',
                                                borderRadius: '10px',
                                                border: hasBlocking ? '1px solid rgba(239, 68, 68, 0.5)' : '1px solid rgba(245, 158, 11, 0.5)',
                                                background: hasBlocking ? 'rgba(239, 68, 68, 0.08)' : 'rgba(245, 158, 11, 0.09)',
                                                display: 'flex',
                                                flexDirection: 'column',
                                                gap: '0.65rem'
                                            }}>
                                                <div style={{
                                                    fontWeight: 700,
                                                    fontSize: '0.92rem',
                                                    color: hasBlocking ? '#dc2626' : '#b45309'
                                                }}>
                                                    {hasBlocking
                                                        ? '🚫 CPF/CNPJ já cadastrado no sistema'
                                                        : '⚠️ Possível tutor já cadastrado'}
                                                </div>

                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                                    {duplicateMatches.map((match) => (
                                                        <div key={match.tutor.id} style={{
                                                            display: 'flex',
                                                            flexWrap: 'wrap',
                                                            justifyContent: 'space-between',
                                                            alignItems: 'center',
                                                            gap: '0.5rem',
                                                            padding: '0.6rem 0.75rem',
                                                            borderRadius: '8px',
                                                            background: 'rgba(255, 255, 255, 0.75)',
                                                            border: '1px solid rgba(148, 163, 184, 0.35)'
                                                        }}>
                                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                                                <strong style={{ fontSize: '0.9rem', color: '#0f172a' }}>
                                                                    {match.tutor.name}
                                                                </strong>
                                                                <span style={{ fontSize: '0.78rem', color: '#475569' }}>
                                                                    {match.tutor.physical_file_number ? `Ficha: ${match.tutor.physical_file_number} • ` : ''}
                                                                    {match.tutor.phone_1 ? `Tel: ${maskPhone(match.tutor.phone_1)}` : 'Sem tel.'}
                                                                    {match.tutor.cpf_cnpj ? ` • CPF/CNPJ: ${match.tutor.cpf_cnpj}` : ''}
                                                                </span>
                                                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '2px' }}>
                                                                    {match.reasons.map(reason => (
                                                                        <span key={reason} style={{
                                                                            fontSize: '0.72rem',
                                                                            fontWeight: 600,
                                                                            padding: '2px 7px',
                                                                            borderRadius: '999px',
                                                                            background: match.isBlocking ? 'rgba(239, 68, 68, 0.14)' : 'rgba(245, 158, 11, 0.18)',
                                                                            color: match.isBlocking ? '#b91c1c' : '#92400e'
                                                                        }}>
                                                                            {reason}
                                                                        </span>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleRowClick(match.tutor as Customer)}
                                                                style={{
                                                                    padding: '6px 12px',
                                                                    borderRadius: '7px',
                                                                    border: '1px solid #0ea5e9',
                                                                    background: '#0ea5e9',
                                                                    color: '#fff',
                                                                    fontSize: '0.8rem',
                                                                    fontWeight: 600,
                                                                    cursor: 'pointer'
                                                                }}
                                                            >
                                                                Abrir cadastro existente
                                                            </button>
                                                        </div>
                                                    ))}
                                                </div>

                                                {!selectedTutor && !hasBlocking && hasConfirmable && (
                                                    <label style={{
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        gap: '8px',
                                                        fontSize: '0.84rem',
                                                        fontWeight: 600,
                                                        color: '#78350f',
                                                        cursor: 'pointer',
                                                        marginTop: '2px'
                                                    }}>
                                                        <input
                                                            type="checkbox"
                                                            checked={confirmDuplicate}
                                                            onChange={(e) => setConfirmDuplicate(e.target.checked)}
                                                        />
                                                        Confirmo que é outro tutor diferente e desejo cadastrar mesmo assim
                                                    </label>
                                                )}
                                            </div>
                                        )
                                    })()}

                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                                        <div>
                                            {selectedTutor && (
                                                <button
                                                    type="button"
                                                    className={styles.cancelBtn}
                                                    style={{ color: 'red', borderColor: 'red', background: 'rgba(255,0,0,0.05)' }}
                                                    onClick={handleDelete}
                                                    disabled={isDeleting || isPending}
                                                >
                                                    {isDeleting ? 'Excluindo...' : 'Excluir'}
                                                </button>
                                            )}
                                        </div>
                                        <div style={{ display: 'flex', gap: '1rem' }}>
                                            <button type="button" className={styles.cancelBtn} onClick={() => setShowModal(false)} disabled={isPending || isDeleting}>
                                                Cancelar
                                            </button>
                                            <button
                                                type="submit"
                                                className={styles.submitButton}
                                                disabled={
                                                    isPending ||
                                                    isDeleting ||
                                                    duplicateMatches.some(m => m.isBlocking) ||
                                                    (!selectedTutor && duplicateMatches.some(m => m.requiresConfirmation) && !confirmDuplicate)
                                                }
                                            >
                                                {isPending ? 'Salvando...' : (selectedTutor ? 'Salvar Alterações' : 'Cadastrar Tutor')}
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                <SendWhatsAppModal
                    isOpen={whatsAppModalOpen}
                    onClose={() => setWhatsAppModalOpen(false)}
                    recipient={whatsAppRecipient}
                />
            </div>
        </PlanGuard>
    )
}
