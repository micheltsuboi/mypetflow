'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import styles from './page.module.css'
import { createClient } from '@/lib/supabase/client'
import TimeClock from '@/components/modules/TimeClock'
import CreditAlerts from '@/components/modules/CreditAlerts'

type ServiceArea = 'all' | 'banho_tosa' | 'creche' | 'hotel'

interface PetToday {
    id: string
    name: string
    breed: string
    area: ServiceArea
    service: string
    status: 'waiting' | 'in_progress' | 'done'
    checkedInAt: string | null
    ownerName: string
}

const areaLabels: Record<ServiceArea, string> = {
    all: 'Todas as Áreas',
    banho_tosa: '🛁 Banho + Tosa',
    creche: '🐕 Creche',
    hotel: '🏨 Hotel'
}

const areaIcons: Record<ServiceArea, string> = {
    all: '📊',
    banho_tosa: '🛁',
    creche: '🐕',
    hotel: '🏨'
}

const statusLabels: Record<string, string> = {
    waiting: 'Aguardando',
    in_progress: 'Em Atendimento',
    done: 'Finalizado'
}

export default function StaffDashboard() {
    const supabase = createClient()
    const [selectedArea, setSelectedArea] = useState<ServiceArea>('all')
    const [petsToday, setPetsToday] = useState<PetToday[]>([])
    const [loading, setLoading] = useState(true)
    const [staffPermissions, setStaffPermissions] = useState<string[]>([])
    const [userName, setUserName] = useState<string>('')
    const [orgName, setOrgName] = useState<string>('')
    const [stats, setStats] = useState({
        appointmentsToday: 0,
        pending: 0,
        inProgress: 0,
        done: 0
    })

    useEffect(() => {
        const fetchDashboardData = async () => {
            try {
                const { data: { user } } = await supabase.auth.getUser()
                if (!user) return

                const { data: profile } = await supabase
                    .from('profiles')
                    .select('full_name, org_id, permissions, organizations(name)')
                    .eq('id', user.id)
                    .single()

                if (!profile?.org_id) return

                if (profile?.full_name) {
                    setUserName(profile.full_name.trim().split(' ')[0])
                } else if (user.user_metadata?.full_name) {
                    setUserName(user.user_metadata.full_name.trim().split(' ')[0])
                } else if (user.email) {
                    setUserName(user.email.split('@')[0])
                }

                if ((profile as any)?.organizations?.name) {
                    setOrgName((profile as any).organizations.name)
                }

                const userPerms = profile.permissions || []
                setStaffPermissions(userPerms)

                // Verificar se o staff possui permissão para atendimento operacional (agenda, banho e tosa, creche, hospedagem)
                const hasOperational = userPerms.some((p: string) => ['agenda', 'banho_tosa', 'creche', 'hospedagem'].includes(p))

                if (hasOperational) {
                    const now = new Date()
                    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString()
                    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59).toISOString()

                    // Fetch Today's Appointments
                    const { data: appts, error: apptError } = await supabase
                        .from('appointments')
                        .select(`
                            id, scheduled_at, status, check_in_date, check_out_date,
                            pets ( id, name, breed, species, customers ( name ) ),
                            services ( name, service_categories ( name ) )
                        `)
                        .eq('org_id', profile.org_id)
                        .or(`and(scheduled_at.gte.${todayStart},scheduled_at.lte.${todayEnd}),and(check_in_date.lte.${todayStart.split('T')[0]},check_out_date.gte.${todayStart.split('T')[0]})`)
                        .not('status', 'in', '("canceled","cancelled")')
                        .order('scheduled_at', { ascending: true })

                    if (apptError) {
                        console.error("Error fetching staff appointments:", apptError)
                    }

                    if (appts) {
                        const mappedPets: PetToday[] = []
                        appts.forEach((a: any) => {
                            const catName = (a.services as any)?.service_categories?.name || ''
                            let area: ServiceArea | null = null
                            if (catName.includes('Banho') || catName.includes('Tosa')) {
                                if (userPerms.includes('banho_tosa') || userPerms.includes('agenda')) area = 'banho_tosa'
                            } else if (catName.includes('Creche')) {
                                if (userPerms.includes('creche') || userPerms.includes('agenda')) area = 'creche'
                            } else if (catName.includes('Hospedagem') || catName.includes('Hotel')) {
                                if (userPerms.includes('hospedagem') || userPerms.includes('agenda')) area = 'hotel'
                            } else if (userPerms.includes('agenda')) {
                                area = 'all'
                            }

                            if (area) {
                                mappedPets.push({
                                    id: a.id,
                                    name: (a.pets as any)?.name || 'Desconhecido',
                                    breed: (a.pets as any)?.breed || '',
                                    area,
                                    service: (a.services as any)?.name || '',
                                    status: a.status === 'done' ? 'done' : a.status === 'in_progress' ? 'in_progress' : 'waiting',
                                    checkedInAt: new Date(a.scheduled_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
                                    ownerName: (a.pets as any)?.customers?.name || 'Cliente'
                                })
                            }
                        })

                        setPetsToday(mappedPets)

                        setStats({
                            appointmentsToday: mappedPets.length,
                            pending: mappedPets.filter(p => p.status === 'waiting').length,
                            inProgress: mappedPets.filter(p => p.status === 'in_progress').length,
                            done: mappedPets.filter(p => p.status === 'done').length
                        })
                    }
                }

            } catch (error) {
                console.error('Erro ao carregar dashboard do staff:', error)
            } finally {
                setLoading(false)
            }
        }

        fetchDashboardData()
    }, [])

    // Determine allowed areas based on permissions
    const allowedAreas: ServiceArea[] = []
    if (staffPermissions.includes('banho_tosa')) allowedAreas.push('banho_tosa')
    if (staffPermissions.includes('creche')) allowedAreas.push('creche')
    if (staffPermissions.includes('hospedagem')) allowedAreas.push('hotel')

    if (staffPermissions.includes('agenda') || allowedAreas.length > 1) {
        allowedAreas.unshift('all')
    }

    const hasOperationalAccess = allowedAreas.length > 0
    const activeArea = allowedAreas.includes(selectedArea) ? selectedArea : (allowedAreas[0] || 'all')

    const filteredPets = activeArea === 'all'
        ? petsToday
        : petsToday.filter(p => p.area === activeArea)

    if (loading) {
        return (
            <div className={styles.loading}>
                <div className={styles.spinner} />
                <p>Carregando dashboard...</p>
            </div>
        )
    }

    return (
        <div className={styles.container}>
            {/* Header / Salutation */}
            <div className={styles.welcomeHeader}>
                <h1 className={styles.title}>👋 Olá, {userName || (orgName ? `Equipe ${orgName}` : 'Equipe')}</h1>
                <p className={styles.subtitle}>Painel de Atendimento</p>
            </div>

            {/* Time Clock & Alerts */}
            <div className={styles.staffTools}>
                {staffPermissions.includes('ponto') && <TimeClock />}
                <CreditAlerts />
            </div>

            {!hasOperationalAccess ? (
                /* Bloco informativo para Staff sem permissões de atendimento operacional (ex: apenas Tutores e Pets) */
                <div style={{
                    background: 'var(--bg-secondary)',
                    padding: '2.5rem 2rem',
                    borderRadius: '16px',
                    border: '1px solid var(--border)',
                    textAlign: 'center',
                    marginTop: '1.5rem',
                    boxShadow: 'var(--shadow-sm)'
                }}>
                    <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>📋</div>
                    <h2 style={{ fontSize: '1.3rem', fontWeight: 700, marginBottom: '0.5rem', color: 'var(--text-primary)' }}>
                        Seu Painel de Atendimento
                    </h2>
                    <p style={{ color: 'var(--text-secondary)', maxWidth: '520px', margin: '0 auto 2rem auto', fontSize: '0.95rem', lineHeight: '1.5' }}>
                        Seu usuário tem acesso aos módulos abaixo. Clique em um dos atalhos ou utilize o menu lateral para acessar:
                    </p>

                    <div style={{ display: 'flex', gap: '1.25rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                        {staffPermissions.includes('tutores') && (
                            <Link href="/owner/tutors" style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.75rem',
                                padding: '1rem 2rem',
                                background: 'var(--primary)',
                                color: 'white',
                                borderRadius: '12px',
                                textDecoration: 'none',
                                fontWeight: 700,
                                fontSize: '1rem',
                                boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
                            }}>
                                👤 Tutores
                            </Link>
                        )}
                        {staffPermissions.includes('pets') && (
                            <Link href="/owner/pets" style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.75rem',
                                padding: '1rem 2rem',
                                background: '#10b981',
                                color: 'white',
                                borderRadius: '12px',
                                textDecoration: 'none',
                                fontWeight: 700,
                                fontSize: '1rem',
                                boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
                            }}>
                                🐾 Pets
                            </Link>
                        )}
                        {staffPermissions.includes('petshop') && (
                            <Link href="/owner/petshop" style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.75rem',
                                padding: '1rem 2rem',
                                background: '#8b5cf6',
                                color: 'white',
                                borderRadius: '12px',
                                textDecoration: 'none',
                                fontWeight: 700,
                                fontSize: '1rem',
                                boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
                            }}>
                                🛍️ Petshop
                            </Link>
                        )}
                        {staffPermissions.includes('cashback') && (
                            <Link href="/owner/cashback" style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.75rem',
                                padding: '1rem 2rem',
                                background: '#ec4899',
                                color: 'white',
                                borderRadius: '12px',
                                textDecoration: 'none',
                                fontWeight: 700,
                                fontSize: '1rem',
                                boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
                            }}>
                                💎 Fidelidade
                            </Link>
                        )}
                    </div>
                </div>
            ) : (
                <>
                    {/* Operational Stats Cards */}
                    <div className={styles.statsGrid}>
                        <div className={styles.statCard}>
                            <div className={styles.statIcon}>📋</div>
                            <div className={styles.statInfo}>
                                <span className={styles.statValue}>{stats.appointmentsToday}</span>
                                <span className={styles.statLabel}>Total Hoje</span>
                            </div>
                        </div>
                        <div className={`${styles.statCard} ${styles.pending}`}>
                            <div className={styles.statIcon}>⏳</div>
                            <div className={styles.statInfo}>
                                <span className={styles.statValue}>{stats.pending}</span>
                                <span className={styles.statLabel}>Aguardando</span>
                            </div>
                        </div>
                        <div className={`${styles.statCard} ${styles.inProgress}`}>
                            <div className={styles.statIcon}>🛁</div>
                            <div className={styles.statInfo}>
                                <span className={styles.statValue}>{stats.inProgress}</span>
                                <span className={styles.statLabel}>Em Atendimento</span>
                            </div>
                        </div>
                        <div className={`${styles.statCard} ${styles.done}`}>
                            <div className={styles.statIcon}>✅</div>
                            <div className={styles.statInfo}>
                                <span className={styles.statValue}>{stats.done}</span>
                                <span className={styles.statLabel}>Finalizados</span>
                            </div>
                        </div>
                    </div>

                    {/* Area Filter Tabs */}
                    <div className={styles.areaTabs}>
                        {allowedAreas.map(area => (
                            <button
                                key={area}
                                className={`${styles.areaTab} ${activeArea === area ? styles.active : ''}`}
                                onClick={() => setSelectedArea(area)}
                            >
                                <span>{areaIcons[area]}</span>
                                <span>{area === 'all' ? 'Todas' : areaLabels[area].split(' ').slice(1).join(' ')}</span>
                                <span className={styles.tabCount}>
                                    {area === 'all'
                                        ? petsToday.length
                                        : petsToday.filter(p => p.area === area).length}
                                </span>
                            </button>
                        ))}
                    </div>

                    {/* Pets List - Reusing Owner's List Style */}
                    <div className={styles.petsSection}>
                        <h2 className={styles.sectionTitle}>
                            {areaLabels[activeArea]} - Pets de Hoje
                        </h2>

                        <div className={styles.petsList}>
                            {filteredPets.map(pet => (
                                <div key={pet.id} className={styles.petCard}>
                                    <div className={styles.petAvatar}>
                                        <span>{areaIcons[pet.area]}</span>
                                    </div>
                                    <div className={styles.petInfo}>
                                        <div className={styles.petHeader}>
                                            <span className={styles.petName}>{pet.name}</span>
                                            <span className={`${styles.statusBadge} ${styles[pet.status]}`}>
                                                {statusLabels[pet.status]}
                                            </span>
                                        </div>
                                        <span className={styles.petBreed}>{pet.breed}</span>
                                        <span className={styles.petService}>{pet.service}</span>
                                    </div>
                                    <div className={styles.petMeta}>
                                        <span className={styles.ownerName}>{pet.ownerName}</span>
                                        {pet.checkedInAt && (
                                            <span className={styles.checkInTime}>Check-in: {pet.checkedInAt}</span>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>

                        {filteredPets.length === 0 && (
                            <div className={styles.emptyState}>
                                <span>🐾</span>
                                <p>Nenhum agendamento encontrado para esta área hoje.</p>
                            </div>
                        )}
                    </div>
                </>
            )}
        </div>
    )
}
