'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import {
    findMatchingDuplicateTutors,
    normalizeTutorCpfCnpj,
    normalizeTutorPhone,
    normalizeTutorText,
    TutorDuplicateCandidate,
    TutorDuplicateMatch
} from '@/utils/tutor-duplicates'

interface CreateTutorState {
    message: string
    success: boolean
}

export async function checkDuplicateTutor(params: {
    name?: string
    phone?: string
    phone_2?: string
    cpf_cnpj?: string
    physical_file_number?: string
    excludeId?: string | null
}): Promise<{ success: boolean; matches: TutorDuplicateMatch[] }> {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return { success: false, matches: [] }

        const { data: profile } = await supabase
            .from('profiles')
            .select('org_id')
            .eq('id', user.id)
            .single()

        if (!profile?.org_id) return { success: false, matches: [] }

        const hasName = normalizeTutorText(params.name).length >= 3
        const hasPhone = normalizeTutorPhone(params.phone).length >= 8 || normalizeTutorPhone(params.phone_2).length >= 8
        const hasCpf = normalizeTutorCpfCnpj(params.cpf_cnpj).length >= 11
        const hasFile = (params.physical_file_number || '').trim().length >= 1

        if (!hasName && !hasPhone && !hasCpf && !hasFile) {
            return { success: true, matches: [] }
        }

        const supabaseAdmin = createAdminClient()
        const { data: customers, error } = await supabaseAdmin
            .from('customers')
            .select('id, name, email, phone_1, phone_2, cep, address, neighborhood, city, cpf_cnpj, instagram, birth_date, physical_file_number, user_id, created_at, pets(name)')
            .eq('org_id', profile.org_id)
            .limit(5000)

        if (error || !customers) {
            console.error('[checkDuplicateTutor] Erro ao consultar tutores:', error)
            return { success: false, matches: [] }
        }

        const matches = findMatchingDuplicateTutors(customers as TutorDuplicateCandidate[], params)
        return { success: true, matches }
    } catch (error) {
        console.error('[checkDuplicateTutor] Erro inesperado:', error)
        return { success: false, matches: [] }
    }
}

export async function createTutor(prevState: CreateTutorState, formData: FormData) {
    const supabase = await createClient()

    // 1. Verify Authentication & Authorization
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
        return { message: 'Não autorizado. Faça login primeiro.', success: false }
    }

    const { data: profile } = await supabase
        .from('profiles')
        .select('role, org_id')
        .eq('id', user.id)
        .single()

    if (!profile || !['superadmin', 'admin', 'staff'].includes(profile.role)) {
        return { message: 'Permissão negada. Apenas staff e administradores podem cadastrar tutores.', success: false }
    }

    // 2. Extract Data
    const name = ((formData.get('name') as string) || '').trim()
    const email = ((formData.get('email') as string) || '').trim()
    const password = formData.get('password') as string
    const phone = formData.get('phone') as string
    const phone_2 = formData.get('phone_2') as string
    const cep = formData.get('cep') as string
    const birthDate = formData.get('birthDate') as string
    const address = formData.get('address') as string
    const neighborhood = formData.get('neighborhood') as string
    const city = formData.get('city') as string
    const instagram = formData.get('instagram') as string
    const cpf_cnpj = ((formData.get('cpf_cnpj') as string) || '').trim()
    const physical_file_number = ((formData.get('physical_file_number') as string) || '').trim()
    const confirmDuplicate = formData.get('confirmDuplicate') === 'true'

    if (!name || !phone) {
        return { message: 'Nome e Telefone são obrigatórios.', success: false }
    }

    let authUserId: string | null = null;
    const supabaseAdmin = createAdminClient()

    // 2.1 Prevenção de cadastro duplicado na mesma organização
    const { data: existingCustomers } = await supabaseAdmin
        .from('customers')
        .select('id, name, phone_1, phone_2, cpf_cnpj, physical_file_number')
        .eq('org_id', profile.org_id)
        .limit(5000)

    if (existingCustomers && existingCustomers.length > 0) {
        const matches = findMatchingDuplicateTutors(existingCustomers as TutorDuplicateCandidate[], {
            name,
            phone,
            phone_2,
            cpf_cnpj,
            physical_file_number
        })

        const blockingMatch = matches.find(m => m.isBlocking)
        if (blockingMatch) {
            const fichaInfo = blockingMatch.tutor.physical_file_number ? ` (Ficha ${blockingMatch.tutor.physical_file_number})` : ''
            return {
                message: `Já existe um tutor cadastrado com este CPF/CNPJ: ${blockingMatch.tutor.name}${fichaInfo}. Abra o cadastro existente em vez de duplicar.`,
                success: false
            }
        }

        if (!confirmDuplicate) {
            const confirmMatch = matches.find(m => m.requiresConfirmation)
            if (confirmMatch) {
                const fichaInfo = confirmMatch.tutor.physical_file_number ? ` (Ficha ${confirmMatch.tutor.physical_file_number})` : ''
                return {
                    message: `Possível cadastro duplicado detectado (${confirmMatch.reasons.join(', ')}): ${confirmMatch.tutor.name}${fichaInfo}. Verifique o cadastro existente ou marque a confirmação para cadastrar mesmo assim.`,
                    success: false
                }
            }
        }
    }

    // 3. Create User with Admin Client ONLY if email AND password are provided
    if (email && password) {
        const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
            email,
            password,
            email_confirm: true, // Auto confirm email for immediate login
            user_metadata: { full_name: name, phone: phone }
        })

        if (createError) {
            if (createError.message.includes('already been registered') || createError.status === 422) {
                return { message: `Este e-mail já está em uso por outro usuário no sistema.`, success: false }
            }
            return { message: `Erro ao criar acesso do portal: ${createError.message}`, success: false }
        }

        if (newUser.user) {
            authUserId = newUser.user.id

            // 4. Update Profile (created by trigger)
            const { error: profileError } = await supabaseAdmin
                .from('profiles')
                .update({
                    role: 'customer',
                    phone: phone,
                    full_name: name
                })
                .eq('id', authUserId)

            if (profileError) {
                // Rollback user creation
                await supabaseAdmin.auth.admin.deleteUser(authUserId)
                return { message: `Erro ao inicializar perfil do tutor: ${profileError.message}`, success: false }
            }
        }
    }

    // 5. Create Customer Record
    // 5. Create Customer Record
    const customerData: Record<string, string | null> = {
        user_id: authUserId,
        org_id: profile.org_id,
        name: name,
        email: email || null,
        phone_1: phone.replace(/\D/g, ""),
        phone_2: phone_2 ? phone_2.replace(/\D/g, "") : null,
        cep: cep ? cep.replace(/\D/g, "") : null,
        address: address || null,
        neighborhood: neighborhood || null,
        city: city || '',
        instagram: instagram || null,
        cpf_cnpj: cpf_cnpj || null,
        physical_file_number: physical_file_number || null,
    }

    if (birthDate) {
        customerData.birth_date = birthDate
    }

    const { error: customerError } = await supabaseAdmin
        .from('customers')
        .insert(customerData)

    if (customerError) {
        // Rollback user creation if it was created
        if (authUserId) {
            await supabaseAdmin.auth.admin.deleteUser(authUserId)
        }
        return { message: `Erro ao criar ficha do tutor: ${customerError.message}`, success: false }
    }

    revalidatePath('/owner/tutors')
    return { message: 'Tutor cadastrado com sucesso!', success: true }
}

export async function updateTutor(prevState: CreateTutorState, formData: FormData) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { message: 'Não autorizado.', success: false }

    const supabaseAdmin = createAdminClient()

    // Extract Data
    const id = formData.get('id') as string
    const name = ((formData.get('name') as string) || '').trim()
    const email = ((formData.get('email') as string) || '').trim()
    const password = formData.get('password') as string // Optional
    const phone = formData.get('phone') as string
    const phone_2 = formData.get('phone_2') as string
    const cep = formData.get('cep') as string
    const birthDate = formData.get('birthDate') as string
    const address = formData.get('address') as string
    const neighborhood = formData.get('neighborhood') as string
    const city = formData.get('city') as string
    const instagram = formData.get('instagram') as string
    const cpf_cnpj = ((formData.get('cpf_cnpj') as string) || '').trim()
    const physical_file_number = ((formData.get('physical_file_number') as string) || '').trim()

    if (!id) return { message: 'ID do tutor não fornecido.', success: false }

    // 1. Get current tutor data to check user_id and org_id
    const { data: currentTutor } = await supabaseAdmin
        .from('customers')
        .select('user_id, email, org_id')
        .eq('id', id)
        .single()

    // 1.1 Impede duplicar CPF/CNPJ de outro tutor da mesma organização
    if (normalizeTutorCpfCnpj(cpf_cnpj) && currentTutor?.org_id) {
        const { data: orgCustomers } = await supabaseAdmin
            .from('customers')
            .select('id, name, phone_1, phone_2, cpf_cnpj, physical_file_number')
            .eq('org_id', currentTutor.org_id)
            .limit(5000)

        if (orgCustomers) {
            const matches = findMatchingDuplicateTutors(orgCustomers as TutorDuplicateCandidate[], {
                cpf_cnpj,
                excludeId: id
            })
            const blockingMatch = matches.find(m => m.isBlocking)
            if (blockingMatch) {
                const fichaInfo = blockingMatch.tutor.physical_file_number ? ` (Ficha ${blockingMatch.tutor.physical_file_number})` : ''
                return {
                    message: `Este CPF/CNPJ já está cadastrado no tutor ${blockingMatch.tutor.name}${fichaInfo}.`,
                    success: false
                }
            }
        }
    }

    let userId = currentTutor?.user_id

    // 2. Handle Portal Access / Password
    if (password) {
        // To create or update an Auth user, we need an email. 
        // If not provided in form, use current email from record.
        const effectiveEmail = email || currentTutor?.email

        if (!userId) {
            if (effectiveEmail) {
                // Create NEW Auth User for existing customer
                const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
                    email: effectiveEmail,
                    password,
                    email_confirm: true,
                    user_metadata: { full_name: name, phone: phone }
                })

                if (createError) {
                    if (createError.message.includes('already been registered') || createError.status === 422) {
                        return { message: `Este e-mail já possui um acesso criado no sistema (provavelmente pelo portal). Se você deseja apenas atualizar o cadastro, apague o que estiver no campo 'Senha' e salve novamente.`, success: false }
                    }
                    return { message: `Erro ao criar acesso: ${createError.message}`, success: false }
                }

                userId = newUser.user?.id

                // Sync Profile
                if (userId) {
                    await supabaseAdmin.from('profiles').update({
                        role: 'customer',
                        phone: phone,
                        full_name: name,
                        org_id: (await supabase.from('profiles').select('org_id').eq('id', user.id).single()).data?.org_id
                    }).eq('id', userId)
                }
            } else {
                return { message: 'Para criar acesso ao portal, é necessário informar um e-mail.', success: false }
            }
        } else {
            // Update existing user password
            const { error: pwdError } = await supabaseAdmin.auth.admin.updateUserById(userId, {
                password: password,
                email: email || undefined // Update email if provided
            })
            if (pwdError) {
                return { message: `Erro ao atualizar senha/acesso: ${pwdError.message}`, success: false }
            }
        }
    }

    // 3. Update Customer Record
    const customerData: Record<string, string | null> = {
        name,
        email,
        phone_1: phone.replace(/\D/g, ""),
        phone_2: phone_2 ? phone_2.replace(/\D/g, "") : null,
        cep: cep ? cep.replace(/\D/g, "") : null,
        address: address || null,
        neighborhood: neighborhood || null,
        city: city || '',
        instagram: instagram || null,
        cpf_cnpj: cpf_cnpj || null,
        physical_file_number: physical_file_number || null,
        user_id: userId || currentTutor?.user_id // Keep or link new userId
    }

    if (birthDate) customerData.birth_date = birthDate

    const { error } = await supabaseAdmin
        .from('customers')
        .update(customerData)
        .eq('id', id)

    if (error) {
        return { message: `Erro ao atualizar tutor: ${error.message}`, success: false }
    }

    // Sync Profile name/phone if connected
    if (userId) {
        await supabaseAdmin.from('profiles').update({
            full_name: name,
            phone: phone,
            email: email
        }).eq('id', userId)
    }

    revalidatePath('/owner/tutors')
    return { message: 'Tutor atualizado com sucesso!', success: true }
}

export async function getTutorDeletionSummary(id: string) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return { success: false, petsCount: 0, petNames: [] as string[], appointmentsCount: 0, packagesCount: 0 }

        const supabaseAdmin = createAdminClient()
        const { data: profile } = await supabaseAdmin
            .from('profiles')
            .select('org_id, role')
            .eq('id', user.id)
            .single()

        const { data: tutor } = await supabaseAdmin
            .from('customers')
            .select('id, org_id')
            .eq('id', id)
            .single()

        if (!tutor || !profile || (profile.role !== 'superadmin' && tutor.org_id !== profile.org_id)) {
            return { success: false, petsCount: 0, petNames: [] as string[], appointmentsCount: 0, packagesCount: 0 }
        }

        const { data: pets } = await supabaseAdmin
            .from('pets')
            .select('id, name')
            .eq('customer_id', id)

        const petIds = (pets || []).map(p => p.id)
        const petNames = (pets || []).map(p => p.name).filter(Boolean)

        const [apptsByCustRes, apptsByPetRes, pkgsRes] = await Promise.all([
            supabaseAdmin.from('appointments').select('id').eq('customer_id', id),
            petIds.length > 0
                ? supabaseAdmin.from('appointments').select('id').in('pet_id', petIds)
                : Promise.resolve({ data: [] as { id: string }[] }),
            supabaseAdmin.from('customer_packages').select('id', { count: 'exact', head: true }).eq('customer_id', id)
        ])

        const apptIdSet = new Set<string>()
        for (const a of apptsByCustRes.data || []) apptIdSet.add(a.id)
        for (const a of apptsByPetRes.data || []) apptIdSet.add(a.id)

        return {
            success: true,
            petsCount: petIds.length,
            petNames,
            appointmentsCount: apptIdSet.size,
            packagesCount: pkgsRes.count || 0
        }
    } catch (err) {
        console.error('[getTutorDeletionSummary] Erro:', err)
        return { success: false, petsCount: 0, petNames: [] as string[], appointmentsCount: 0, packagesCount: 0 }
    }
}

export async function deleteTutor(id: string) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { message: 'Não autorizado.', success: false }

    const supabaseAdmin = createAdminClient()

    const { data: profile } = await supabaseAdmin
        .from('profiles')
        .select('org_id, role')
        .eq('id', user.id)
        .single()

    if (!profile || !['superadmin', 'admin', 'owner', 'staff'].includes(profile.role)) {
        return { message: 'Permissão negada para excluir tutores.', success: false }
    }

    const { data: tutor } = await supabaseAdmin
        .from('customers')
        .select('id, org_id')
        .eq('id', id)
        .single()

    if (!tutor) {
        return { message: 'Tutor não encontrado.', success: false }
    }

    if (profile.role !== 'superadmin' && tutor.org_id !== profile.org_id) {
        return { message: 'Não autorizado para esta organização.', success: false }
    }

    // 1. Buscar pets e agendamentos vinculados ao tutor para limpar FKs antes de excluir
    const { data: pets } = await supabaseAdmin
        .from('pets')
        .select('id')
        .eq('customer_id', id)

    const petIds = (pets || []).map(p => p.id)

    const [apptsByCustRes, apptsByPetRes] = await Promise.all([
        supabaseAdmin.from('appointments').select('id').eq('customer_id', id),
        petIds.length > 0
            ? supabaseAdmin.from('appointments').select('id').in('pet_id', petIds)
            : Promise.resolve({ data: [] as { id: string }[] })
    ])

    const apptIds = Array.from(new Set([
        ...(apptsByCustRes.data || []).map(a => a.id),
        ...(apptsByPetRes.data || []).map(a => a.id)
    ]))

    if (apptIds.length > 0) {
        await supabaseAdmin
            .from('package_sessions')
            .update({ appointment_id: null, status: 'pending', scheduled_at: null })
            .in('appointment_id', apptIds)

        await supabaseAdmin
            .from('vet_consultations')
            .update({ appointment_id: null })
            .in('appointment_id', apptIds)

        await supabaseAdmin.from('daily_reports').delete().in('appointment_id', apptIds)
        await supabaseAdmin.from('appointment_daily_reports').delete().in('appointment_id', apptIds)
        await supabaseAdmin.from('vet_alerts').delete().in('appointment_id', apptIds)
        await supabaseAdmin.from('financial_transactions').delete().in('reference_id', apptIds)

        const { data: nfs } = await supabaseAdmin
            .from('notas_fiscais')
            .select('id, referencia, retorno_focus')
            .in('origem_id', apptIds)
            .eq('origem_tipo', 'agendamento')

        if (nfs) {
            for (const nf of nfs) {
                if (nf.referencia) {
                    const currentFocusData = (nf.retorno_focus && typeof nf.retorno_focus === 'object') ? nf.retorno_focus : {}
                    await supabaseAdmin
                        .from('notas_fiscais')
                        .update({
                            retorno_focus: { ...currentFocusData, _sistema_oculto: true }
                        })
                        .eq('id', nf.id)
                } else {
                    await supabaseAdmin.from('notas_fiscais').delete().eq('id', nf.id)
                }
            }
        }

        const { error: apptDelErr } = await supabaseAdmin
            .from('appointments')
            .delete()
            .in('id', apptIds)

        if (apptDelErr) {
            console.error('Erro ao excluir agendamentos do tutor:', apptDelErr)
            return { message: `Erro ao limpar agendamentos do tutor: ${apptDelErr.message}`, success: false }
        }
    }

    // 2. Limpar registros de cashback que referenciam customers(id) sem CASCADE
    await supabaseAdmin.from('cashback_history').delete().eq('tutor_id', id)
    await supabaseAdmin.from('cashback_transactions').delete().eq('tutor_id', id)
    await supabaseAdmin.from('cashbacks').delete().eq('tutor_id', id)

    // 3. Desvincular pedidos PDV e solicitações de laboratório (preservando histórico)
    await supabaseAdmin.from('orders').update({ customer_id: null }).eq('customer_id', id)
    await supabaseAdmin.from('lab_requests').update({ tutor_id: null }).eq('tutor_id', id)

    // 4. Excluir tutor (pets, customer_packages, etc. possuem ON DELETE CASCADE)
    const { error } = await supabaseAdmin
        .from('customers')
        .delete()
        .eq('id', id)

    if (error) {
        console.error('Erro ao excluir tutor:', error)
        return { message: `Erro ao excluir: ${error.message}`, success: false }
    }

    revalidatePath('/owner/tutors')
    revalidatePath('/owner/pets')
    revalidatePath('/owner/agenda')
    revalidatePath('/owner/banho-tosa')
    revalidatePath('/owner/creche')
    revalidatePath('/owner/hospedagem')
    return { message: 'Tutor excluído com sucesso!', success: true }
}

export async function searchTutors(query: string) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return { success: false, message: 'Não autorizado' }

        const { data: profile } = await supabase
            .from('profiles')
            .select('org_id')
            .eq('id', user.id)
            .single()

        if (!profile?.org_id) return { success: false, message: 'Org não encontrada' }

        const trimmed = query.trim().replace(/^#+/, '')
        if (!trimmed) return { success: true, data: [] }

        const words = trimmed.split(/\s+/).filter(w => w.length > 0)
        if (words.length === 0) return { success: true, data: [] }

        const normalizeStr = (str: string) => {
            if (!str) return ""
            return str.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        }

        const stopWords = new Set(['ficha', 'fichas', 'n', 'nº', 'no', 'num', 'numero', 'número'])
        let searchWords = words.filter(w => !stopWords.has(normalizeStr(w)))
        if (searchWords.length === 0) searchWords = words

        const orClauses = searchWords.map(w => 
            `name.ilike.%${w}%,physical_file_number.ilike.%${w}%,phone_1.ilike.%${w}%,cpf.ilike.%${w}%`
        ).join(',')

        const { data, error } = await supabase
            .from('customers')
            .select('id, name, phone_1, physical_file_number, cpf')
            .eq('org_id', profile.org_id)
            .or(orClauses)
            .limit(50)

        if (error) throw error

        const normalizedWords = searchWords.map(w => normalizeStr(w))

        const filtered = (data || []).filter(tutor => {
            const name = normalizeStr(tutor.name || '')
            const file = normalizeStr(tutor.physical_file_number || '')
            const phone = normalizeStr(tutor.phone_1 || '')
            const cpf = normalizeStr(tutor.cpf || '')

            return normalizedWords.every(word => 
                name.includes(word) || 
                file.includes(word) || 
                phone.includes(word) || 
                cpf.includes(word)
            )
        })

        // Ordenação inteligente: match exato de ficha ou início de nome no topo
        const lowerTrimmed = trimmed.toLowerCase()
        filtered.sort((a, b) => {
            const aFile = (a.physical_file_number || '').trim().toLowerCase()
            const bFile = (b.physical_file_number || '').trim().toLowerCase()

            if (aFile === lowerTrimmed && bFile !== lowerTrimmed) return -1
            if (bFile === lowerTrimmed && aFile !== lowerTrimmed) return 1

            const aName = (a.name || '').toLowerCase()
            const bName = (b.name || '').toLowerCase()
            if (aName.startsWith(lowerTrimmed) && !bName.startsWith(lowerTrimmed)) return -1
            if (bName.startsWith(lowerTrimmed) && !aName.startsWith(lowerTrimmed)) return 1

            return aName.localeCompare(bName)
        })

        return { success: true, data: filtered.slice(0, 15) }
    } catch (error) {
        console.error('Error searching tutors:', error)
        return { success: false, message: 'Erro ao buscar tutores' }
    }
}
