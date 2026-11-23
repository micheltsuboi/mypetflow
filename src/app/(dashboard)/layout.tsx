'use client'

import { useState, useEffect } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import styles from './layout.module.css'
import { createClient } from '@/lib/supabase/client'
import Notifications from '@/components/Notifications'
import PetRegistrationModal from '@/components/modules/PetRegistrationModal'
import VetAlertsNotification from '@/components/VetAlertsNotification'
import AIAssistantWidget from '@/components/ui/AIAssistantWidget'

export default function DashboardLayout({
    children,
}: {
    children: React.ReactNode
}) {
    const pathname = usePathname()

    const isOwner = pathname?.startsWith('/owner')
    const isMasterAdmin = pathname?.startsWith('/master-admin')

    const [user, setUser] = useState<{ name: string; role: string; org_id?: string | null; avatar_url?: string | null; permissions?: string[]; planFeatures?: string[] } | null>(null)
    const [isSidebarOpen, setIsSidebarOpen] = useState(false)
    const [showPetModal, setShowPetModal] = useState(false)
    const [expandedMenus, setExpandedMenus] = useState<Record<string, boolean>>({})

    const toggleMenu = (name: string) => {
        setExpandedMenus(prev => ({
            ...prev,
            [name]: !prev[name]
        }))
    }
    const supabase = createClient()
    const router = useRouter()

    const staffNavigation = [
        { name: 'Dashboard', href: '/staff', icon: '📊' },
        { name: 'Agenda', href: '/owner/agenda', icon: '📅' },
        { name: 'Banho e Tosa', href: '/owner/banho-tosa', icon: '🛁' },
        { name: 'Creche', href: '/owner/creche', icon: '🐾' },
        { name: 'Hospedagem', href: '/owner/hospedagem', icon: '🏨' },
        { name: 'Tutores', href: '/owner/tutors', icon: '👤' },
        { name: 'Pets', href: '/owner/pets', icon: '🐾' },
        { name: 'Serviços', href: '/owner/services', icon: '✂️' },
        { name: 'Pacotes', href: '/owner/packages', icon: '📦' },
        { name: 'Mensalidades', href: '/owner/mensalidades', icon: '🔄' },
        { name: 'Petshop', href: '/owner/petshop', icon: '🛍️' },
        { name: 'Fidelidade', href: '/owner/cashback', icon: '💎' },
        {
            name: 'Clínica Veterinária',
            icon: '⚕️',
            children: [
                { name: 'Veterinários', href: '/owner/veterinary', icon: '👨‍⚕️' },
                { name: 'Consultas', href: '/owner/consultas', icon: '🩺' },
                { name: 'Catálogo de Exames', href: '/owner/exams', icon: '🧪' },
            ]
        },
        {
            name: 'Hospital',
            icon: '🏥',
            children: [
                { name: 'Mapa de Leitos', href: '/owner/hospital', icon: '🛌' },
                { name: 'Catálogo de Medicações', href: '/owner/hospital/medicacoes', icon: '💊' },
                { name: 'Configuração de Setores', href: '/owner/hospital/config', icon: '⚙️' },
            ]
        },
        {
            name: 'Laboratório',
            icon: '🔬',
            children: [
                { name: 'Requisições & Laudos', href: '/owner/laboratorio', icon: '📋' },
                { name: 'Parâmetros & Referências', href: '/owner/laboratorio/parametros', icon: '⚙️' },
            ]
        },
        { name: 'Questionário', href: '/owner/assessment', icon: '📋' },
    ]

    const ownerNavigation = [
        { name: 'Dashboard', href: '/owner', icon: '📊' },
        { name: 'Agenda', href: '/owner/agenda', icon: '📅' },
        { name: 'Banho e Tosa', href: '/owner/banho-tosa', icon: '🛁' },
        { name: 'Creche', href: '/owner/creche', icon: '🐾' },
        { name: 'Hospedagem', href: '/owner/hospedagem', icon: '🏨' },
        { name: 'Financeiro', href: '/owner/financeiro', icon: '💰' },
        { name: 'Tutores', href: '/owner/tutors', icon: '👤' },
        { name: 'Pets', href: '/owner/pets', icon: '🐶' },
        { name: 'Serviços', href: '/owner/services', icon: '✂️' },
        { name: 'Pacotes', href: '/owner/packages', icon: '📦' },
        { name: 'Mensalidades', href: '/owner/mensalidades', icon: '🔄' },
        { name: 'Petshop', href: '/owner/petshop', icon: '🛍️' },
        { name: 'Vacinas', href: '/owner/vacinas', icon: '💉' },
        { name: 'Fidelidade', href: '/owner/cashback', icon: '💎' },
        {
            name: 'Clínica Veterinária',
            icon: '⚕️',
            children: [
                { name: 'Veterinários', href: '/owner/veterinary', icon: '👨‍⚕️' },
                { name: 'Consultas', href: '/owner/consultas', icon: '🩺' },
                { name: 'Catálogo de Exames', href: '/owner/exams', icon: '🧪' },
            ]
        },
        {
            name: 'Hospital',
            icon: '🏥',
            children: [
                { name: 'Mapa de Leitos', href: '/owner/hospital', icon: '🛌' },
                { name: 'Catálogo de Medicações', href: '/owner/hospital/medicacoes', icon: '💊' },
                { name: 'Configuração de Setores', href: '/owner/hospital/config', icon: '⚙️' },
            ]
        },
        {
            name: 'Laboratório',
            icon: '🔬',
            children: [
                { name: 'Requisições & Laudos', href: '/owner/laboratorio', icon: '📋' },
                { name: 'Parâmetros & Referências', href: '/owner/laboratorio/parametros', icon: '⚙️' },
            ]
        },
        { name: 'Questionário', href: '/owner/assessment', icon: '📋' },
        { name: 'Usuários', href: '/owner/usuarios', icon: '👥' },
        { name: 'Ponto', href: '/owner/ponto', icon: '⏰' },
        { name: 'Integrações', href: '/owner/integracoes', icon: '🔌' },
        { name: 'Disparo em Massa', href: '/owner/disparo-massa', icon: '📢' },
        { name: 'Notas Fiscais', href: '/owner/nota-fiscal', icon: '🧾' },
    ]

    const masterAdminNavigation = [
        { name: 'Dashboard', href: '/master-admin', icon: '⚡' },
        { name: 'Clientes', href: '/master-admin/clientes', icon: '🏢' },
        { name: 'Planos SaaS', href: '/master-admin/planos', icon: '💎' },
        { name: 'Painel Loja', href: '/owner', icon: '🏪' },
    ]

    const tutorNavigation = [
        { name: 'Início', href: '/tutor', icon: '🏠' },
        { name: 'Histórico', href: '/tutor/history', icon: '📜' },
        { name: 'Agendar', href: '/tutor/booking', icon: '📅' },
        { name: 'Galeria', href: '/tutor/gallery', icon: '🖼️' },
        { name: 'Avaliações de Saúde', href: '/tutor/avaliacoes', icon: '📋' },
        { name: 'Cadastrar Pet', href: '#', icon: '🐶', action: 'cadastrar-pet' },
        { name: 'Perfil', href: '/tutor/profile', icon: '👤' },
    ]

    useEffect(() => {
        const getUser = async () => {
            const { data: { user } } = await supabase.auth.getUser()
            if (user) {
                // Fetch profile
                const { data: profile } = await supabase
                    .from('profiles')
                    .select('full_name, role, org_id, avatar_url, is_active, permissions')
                    .eq('id', user.id)
                    .single()

                if (profile) {
                    const permissions = profile.permissions || []
                    const isVetExpert = permissions.includes('clinica_vet')

                    // 1. Verificar se o perfil do usuário está ativo
                    if (profile.is_active === false) {
                        await supabase.auth.signOut()
                        setTimeout(() => {
                            router.push('/?error=Sua%20conta%20está%20desativada.%20Entre%20em%20contato%20com%20o%20administrador.')
                        }, 100)
                        return
                    }

                    // 2. Verificar se a organização está ativa (Ignorar para Master Admin)
                    let planFeatures: string[] = []

                    if (profile.org_id && profile.role !== 'superadmin') {
                        const { data: org } = await supabase
                            .from('organizations')
                            .select('is_active, saas_plans(features)')
                            .eq('id', profile.org_id)
                            .maybeSingle()

                        if (org) {
                            if (org.is_active === false) {
                                await supabase.auth.signOut()
                                setTimeout(() => {
                                    router.push('/?error=O%20acesso%20desta%20empresa%20está%20suspenso.%20Entre%20em%20contato%20com%20a%20MyPet%20Flow.')
                                }, 100)
                                return
                            }

                            // Coletar features do plano se existir
                            if (org.saas_plans && typeof org.saas_plans === 'object') {
                                planFeatures = (org.saas_plans as any).features || []
                            }
                        }
                    }

                    setUser({
                        name: profile.full_name || user.email?.split('@')[0] || 'Usuário',
                        role: profile.role === 'superadmin' ? 'Super Admin' :
                            profile.role === 'admin' ? 'Administrador' :
                                profile.role === 'staff' ? (isVetExpert ? 'Médico Veterinário' : 'Staff') :
                                    profile.role === 'customer' ? 'Tutor' : 'Usuário',
                        org_id: profile.org_id,
                        avatar_url: profile.avatar_url,
                        permissions: permissions,
                        planFeatures
                    })
                }
            }
        }
        getUser()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    // Redirecionar Staff que tentar acessar /owner diretamente
    useEffect(() => {
        if (user && (user.role === 'Staff' || user.role === 'Médico Veterinário')) {
            if (pathname === '/owner') {
                router.replace('/staff')
            }
        }
    }, [user, pathname, router])

    const checkStaffRouteAccess = (path: string, perms: string[]) => {
        if (!path.startsWith('/owner')) return true
        if (path === '/owner/profile') return true
        if (path === '/owner') return false

        if (path.startsWith('/owner/agenda')) return perms.includes('agenda')
        if (path.startsWith('/owner/banho-tosa')) return perms.includes('banho_tosa')
        if (path.startsWith('/owner/creche')) return perms.includes('creche')
        if (path.startsWith('/owner/hospedagem')) return perms.includes('hospedagem')
        if (path.startsWith('/owner/tutors')) return perms.includes('tutores')
        if (path.startsWith('/owner/pets')) return perms.includes('pets')
        if (path.startsWith('/owner/petshop')) return perms.includes('petshop')
        if (path.startsWith('/owner/cashback')) return perms.includes('cashback')
        if (path.startsWith('/owner/services')) return perms.includes('servicos')
        if (path.startsWith('/owner/packages')) return perms.includes('agenda') || perms.includes('servicos') || perms.includes('banho_tosa')
        if (path.startsWith('/owner/mensalidades')) return perms.includes('agenda') || perms.includes('creche') || perms.includes('hospedagem')
        if (path.startsWith('/owner/vacinas') || path.startsWith('/owner/vaccines')) return perms.includes('pets') || perms.includes('clinica_vet')
        if (path.startsWith('/owner/veterinary') || path.startsWith('/owner/consultas') || path.startsWith('/owner/exams') || path.startsWith('/owner/laboratorio')) return perms.includes('clinica_vet')
        if (path.startsWith('/owner/hospital')) return perms.includes('hospital')
        if (path.startsWith('/owner/assessment')) return perms.includes('assessment')
        if (path.startsWith('/owner/ponto')) return perms.includes('ponto')

        // Rotas estritamente administrativas: financeiro, usuarios, nota-fiscal, configuracoes, etc.
        return false
    }

    const handleSignOut = async () => {
        await supabase.auth.signOut()
        router.push('/')
    }

    // Determine target navigation based on role AND current path to prevent confusion
    let navigation = [...staffNavigation]

    console.log('Layout logic - Current user role:', user?.role, 'Org:', user?.org_id, 'Path:', pathname)

    const isTutorRoute = pathname?.startsWith('/tutor')

    // SaaS Master Admin: role is Super Admin AND has NO org_id
    const isSaaSMaster = user?.role === 'Super Admin' && !user?.org_id

    if (isTutorRoute) {
        console.log('Layout: Using Tutor Navigation')
        navigation = tutorNavigation
    } else if (isSaaSMaster && isMasterAdmin) {
        console.log('Layout: Using Master Admin Navigation')
        navigation = masterAdminNavigation
    } else if (user?.role === 'Super Admin' && isOwner) {
        console.log('Layout: Using Owner Navigation for Business Super Admin')
        navigation = ownerNavigation
    } else if (user?.role === 'Administrador' && isOwner) {
        console.log('Layout: Using Owner Navigation')
        navigation = ownerNavigation
    } else if ((user?.role === 'Staff' || user?.role === 'Médico Veterinário') && (isOwner || pathname === '/staff')) {
        console.log('Layout: Using Staff Navigation')
        // Staff might access some /owner pages (like agenda) but should see staff menu
        navigation = staffNavigation
    } else {
        // Fallback based on path if role mismatches or is loading
        console.log('Layout: Using Fallback Navigation based on path')
        navigation = isMasterAdmin ? (isSaaSMaster ? masterAdminNavigation : ownerNavigation) : (isOwner ? ownerNavigation : staffNavigation)
    }

    // Extra safety: Filter out 'Usuários' for Staff, and apply granular permissions
    // Apply this AFTER determining the base navigation array
    if (user?.role === 'Staff' || user?.role === 'Médico Veterinário' || !user) {
        const perms = user?.permissions || []
        navigation = navigation.filter((item: any) => {
            const hasPermission = (name: string) => {
                if (name === 'Dashboard') return true
                if (name === 'Agenda') return perms.includes('agenda')
                if (name === 'Banho e Tosa') return perms.includes('banho_tosa')
                if (name === 'Creche') return perms.includes('creche')
                if (name === 'Hospedagem') return perms.includes('hospedagem')
                if (name === 'Tutores') return perms.includes('tutores')
                if (name === 'Pets') return perms.includes('pets')
                if (name === 'Petshop') return perms.includes('petshop')
                if (name === 'Fidelidade') return perms.includes('cashback')
                if (name === 'Serviços') return perms.includes('servicos')
                if (name === 'Clínica Veterinária' ||
                    name === 'Veterinários' ||
                    name === 'Consultas' ||
                    name === 'Catálogo de Exames') return perms.includes('clinica_vet')
                if (name === 'Hospital') return perms.includes('hospital')
                if (name === 'Questionário') return perms.includes('assessment')
                if (name === 'Ponto') return perms.includes('ponto')
                if (name === 'Vacinas') return perms.includes('pets') || perms.includes('petshop') || perms.includes('clinica_vet')
                return false
            }

            if (item.children) {
                item.children = item.children.filter((sub: any) => hasPermission(sub.name))
                return item.children.length > 0
            }

            return hasPermission(item.name)
        })
    }

    // Aplicação da Restrição do PLANO SAAS (Para Owner e Staff)
    // Se a organização não tem um plano definido (planFeatures empty), o acesso é bloqueado.
    if ((isOwner || pathname === '/staff') && user?.role !== 'Super Admin') {
        const hasPlanDefined = user?.planFeatures && user.planFeatures.length > 0;

        if (hasPlanDefined) {
            const planFeat = user.planFeatures || [];
            navigation = navigation.filter((item: any) => {
                const hasPlanFeature = (name: string) => {
                    if (name === 'Dashboard') return true
                    if (name === 'Usuários') return planFeat.includes('usuarios')
                    if (name === 'Financeiro') return planFeat.includes('financeiro')
                    if (name === 'Agenda') return planFeat.includes('agenda')
                    if (name === 'Banho e Tosa') return planFeat.includes('banho_tosa')
                    if (name === 'Creche') return planFeat.includes('creche')
                    if (name === 'Hospedagem') return planFeat.includes('hospedagem')
                    if (name === 'Tutores') return planFeat.includes('tutores')
                    if (name === 'Pets') return planFeat.includes('pets')
                    if (name === 'Petshop') return planFeat.includes('petshop')
                    if (name === 'Fidelidade') return planFeat.includes('cashback')
                    if (name === 'Serviços') return planFeat.includes('servicos')
                    if (name === 'Pacotes') return planFeat.includes('pacotes')
                    if (name === 'Mensalidades') return planFeat.includes('mensalidades')
                    if (name === 'Clínica Veterinária' ||
                        name === 'Veterinários' ||
                        name === 'Consultas' ||
                        name === 'Catálogo de Exames') return planFeat.includes('clinica_vet')
                    if (name === 'Hospital' ||
                        name === 'Mapa de Leitos' ||
                        name === 'Catálogo de Medicações' ||
                        name === 'Configuração de Setores') return planFeat.includes('hospital')
                    if (name === 'Laboratório' ||
                        name === 'Requisições & Laudos' ||
                        name === 'Parâmetros & Referências') return planFeat.includes('laboratorio') || planFeat.includes('clinica_vet') || planFeat.includes('hospital')
                    if (name === 'Questionário') return planFeat.includes('assessment')
                    if (name === 'Ponto') return planFeat.includes('ponto')
                    if (name === 'Integrações') return true
                    if (name === 'Disparo em Massa') return planFeat.includes('disparo_massa')
                    if (name === 'Notas Fiscais') return planFeat.includes('nota_fiscal')
                    if (name === 'Vacinas') return planFeat.includes('pets') || planFeat.includes('petshop') || planFeat.includes('clinica_vet')
                    return false;
                }

                if (item.children) {
                    item.children = item.children.filter((sub: any) => hasPlanFeature(sub.name))
                    return item.children.length > 0
                }

                return hasPlanFeature(item.name)
            })
        } else if (user) {
            // Se o usuário está logado mas não há plano definido, limpamos a navegação
            // Exceto uma mensagem indicativa.
            navigation = [{ name: 'Plano Requerido', href: '#', icon: '🚫' }]
        }
    }

    return (
        <div className={styles.container}>
            {/* Mobile Overlay */}
            {isSidebarOpen && (
                <div
                    className={styles.overlay}
                    onClick={() => setIsSidebarOpen(false)}
                />
            )}

            {/* Sidebar */}
            <aside className={`${styles.sidebar} ${isSidebarOpen ? styles.sidebarOpen : ''}`}>
                <div className={styles.logo} style={{ display: 'flex', justifyContent: 'center', width: '100%' }}>
                    <Image
                        src="/LOGO-02.png"
                        alt="MyPet Flow"
                        width={180}
                        height={40}
                        className={styles.logoImage}
                        style={{ objectFit: 'contain', width: '80%', height: 'auto' }}
                        priority
                    />
                    <button
                        className={styles.closeMenu}
                        onClick={() => setIsSidebarOpen(false)}
                    >
                        ✕
                    </button>
                </div>

                <nav className={styles.nav}>
                    {navigation.map((item: any) => {
                        const hasChildren = item.children && item.children.length > 0
                        const isChildActive = hasChildren && item.children.some((child: any) => pathname === child.href.split('?')[0])
                        const isExpanded = expandedMenus[item.name] || isChildActive

                        if (item.action === 'cadastrar-pet') {
                            return (
                                <button
                                    key={item.href || item.name}
                                    className={`${styles.navItem}`}
                                    onClick={() => {
                                        setIsSidebarOpen(false)
                                        setShowPetModal(true)
                                    }}
                                    style={{ background: 'transparent', border: 'none', width: '100%', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' }}
                                >
                                    <span className={styles.navIcon}>{item.icon}</span>
                                    <span className={styles.navLabel}>{item.name}</span>
                                </button>
                            )
                        }

                        if (hasChildren) {
                            return (
                                <div key={item.name} className={styles.menuGroup}>
                                    <button
                                        className={`${styles.navItem} ${isExpanded ? styles.expanded : ''}`}
                                        onClick={() => toggleMenu(item.name)}
                                        style={{ background: 'transparent', border: 'none', width: '100%', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' }}
                                    >
                                        <span className={styles.navIcon}>{item.icon}</span>
                                        <span className={styles.navLabel}>{item.name}</span>
                                        <span className={`${styles.chevron} ${isExpanded ? styles.chevronExpanded : ''}`}>▶</span>
                                    </button>
                                    {isExpanded && (
                                        <div className={styles.submenuContainer}>
                                            {item.children.map((child: any) => {
                                                const childPath = child.href.split('?')[0]
                                                const isActive = pathname === childPath
                                                return (
                                                    <Link
                                                        key={child.href}
                                                        href={child.href}
                                                        className={`${styles.navSubItem} ${isActive ? styles.active : ''}`}
                                                        onClick={() => setIsSidebarOpen(false)}
                                                    >
                                                        <span className={styles.navIcon}>{child.icon}</span>
                                                        <span className={styles.navLabel}>{child.name}</span>
                                                    </Link>
                                                )
                                            })}
                                        </div>
                                    )}
                                </div>
                            )
                        }

                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                className={`${styles.navItem} ${pathname === item.href ? styles.active : ''}`}
                                onClick={() => setIsSidebarOpen(false)}
                            >
                                <span className={styles.navIcon}>{item.icon}</span>
                                <span className={styles.navLabel}>{item.name}</span>
                            </Link>
                        )
                    })}
                </nav>

                <div className={styles.sidebarFooter}>
                    <button className={styles.clockButton} onClick={handleSignOut}>
                        <span>🚪</span>
                        <span>Sair</span>
                    </button>
                </div>
            </aside>

            {/* Main Content */}
            <main className={styles.main}>
                <header className={styles.header}>
                    <div className={styles.headerLeft}>
                        <div className={styles.headerTop}>
                            <button
                                className={styles.menuButton}
                                onClick={() => setIsSidebarOpen(true)}
                            >
                                ☰
                            </button>
                            <h1 className={styles.pageTitle}>Dashboard</h1>
                        </div>
                        <span className={styles.date}>
                            {new Date().toLocaleDateString('pt-BR', {
                                weekday: 'long',
                                day: 'numeric',
                                month: 'long'
                            })}
                        </span>
                    </div>


                    <div className={styles.headerRight} style={{ display: 'flex', alignItems: 'center' }}>
                        {!isTutorRoute && <Notifications />}

                        <Link href={isTutorRoute ? "/tutor/profile" : "/owner/profile"} style={{ textDecoration: 'none', color: 'inherit', display: 'flex', alignItems: 'center' }}>
                            <div className={styles.userInfo}>
                                <span className={styles.userName}>{user?.name || 'Carregando...'}</span>
                                <span className={styles.userRole}>{user?.role || '...'}</span>
                            </div>
                            <div className={styles.avatar}>
                                {user?.avatar_url ? (
                                    <Image src={user.avatar_url} alt={user.name} width={44} height={44} className={styles.avatarImage} />
                                ) : (
                                    user?.name?.charAt(0).toUpperCase() || '?'
                                )}
                            </div>
                        </Link>
                    </div>
                </header>

                <div className={styles.content}>
                    {(() => {
                        const isStaffUser = user?.role === 'Staff' || user?.role === 'Médico Veterinário'
                        const hasRoutePermission = isStaffUser ? checkStaffRouteAccess(pathname, user?.permissions || []) : true

                        if (!hasRoutePermission) {
                            return (
                                <div style={{
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    padding: '4rem 2rem',
                                    textAlign: 'center',
                                    background: 'var(--bg-secondary)',
                                    borderRadius: '16px',
                                    border: '1px solid var(--border)',
                                    margin: '3rem auto',
                                    maxWidth: '520px',
                                    boxShadow: 'var(--shadow-md)'
                                }}>
                                    <div style={{ fontSize: '3.5rem', marginBottom: '1rem' }}>🔒</div>
                                    <h2 style={{ fontSize: '1.4rem', fontWeight: 700, marginBottom: '0.75rem', color: 'var(--text-primary)' }}>Módulo Restrito</h2>
                                    <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem', lineHeight: '1.6', fontSize: '0.95rem' }}>
                                        Seu perfil de usuário não possui permissão para acessar este módulo. Caso necessite de acesso, solicite a liberação ao administrador da sua empresa.
                                    </p>
                                    <Link href="/staff" style={{
                                        padding: '0.75rem 1.75rem',
                                        background: 'var(--primary)',
                                        color: 'white',
                                        borderRadius: '10px',
                                        textDecoration: 'none',
                                        fontWeight: 600,
                                        fontSize: '0.95rem'
                                    }}>
                                        Voltar ao Meu Painel
                                    </Link>
                                </div>
                            )
                        }

                        return children
                    })()}
                </div>
                {/* Alertas Veterinários em Tempo Real */}
                {user?.org_id && user.role !== 'tutor' && (
                    <VetAlertsNotification orgId={user.org_id} />
                )}
                {/* Assistente de IA / Guia do Usuário */}
                {user && user.role !== 'tutor' && (
                    <AIAssistantWidget user={user} pathname={pathname} />
                )}
            </main>

            {showPetModal && (
                <PetRegistrationModal
                    onClose={() => setShowPetModal(false)}
                    onSuccess={() => {
                        setShowPetModal(false)
                        // Trigger a page reload or event to refresh tutor page data if needed
                        window.location.reload()
                    }}
                />
            )}
        </div>
    )
}
