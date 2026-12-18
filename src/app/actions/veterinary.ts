'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { sendWhatsAppMessage } from '@/lib/whatsapp'
import { getFirstName, getBestWhatsAppPhone } from '@/utils/formatters'

// ==========================================
// VETERINARIANS
// ==========================================

export async function getVeterinarians() {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return []

        const { data: profile } = await supabase
            .from('profiles')
            .select('org_id')
            .eq('id', user.id)
            .single()

        if (!profile?.org_id) return []

        const { data, error } = await supabase
            .from('veterinarians')
            .select('*')
            .eq('org_id', profile.org_id)
            .order('name')

        if (error) throw error
        return data || []
    } catch (error) {
        console.error('Error fetching veterinarians:', error)
        return []
    }
}

export async function createVeterinarian(formData: FormData) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return { success: false, message: 'Não autorizado.' }

        const { data: profile } = await supabase
            .from('profiles')
            .select('org_id')
            .eq('id', user.id)
            .single()

        if (!profile?.org_id) return { success: false, message: 'Organização não encontrada.' }

        const name = formData.get('name') as string
        const crmv = formData.get('crmv') as string
        const cpf = formData.get('cpf') as string || null
        const specialty = formData.get('specialty') as string || null
        const phone = formData.get('phone') as string || null
        const email = formData.get('email') as string || null
        const consultation_base_price = parseFloat(formData.get('consultation_base_price') as string || '0')
        const is_active = formData.get('is_active') === 'on' || formData.get('is_active') === 'true'
        const password = formData.get('password') as string || null

        if (!name || !crmv) return { success: false, message: 'Nome e CRMV são obrigatórios.' }

        let authUserId = null;

        // Create login if password is provided
        if (password && email) {
            const supabaseAdmin = createAdminClient()
            const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
                email,
                password,
                email_confirm: true,
                user_metadata: { full_name: name }
            })

            if (createError) {
                return { success: false, message: `Erro ao criar login: ${createError.message}` }
            }

            if (newUser?.user) {
                authUserId = newUser.user.id
                // Upsert profile for the new user (role: staff, permissions: clinica_vet)
                await supabaseAdmin.from('profiles').upsert({
                    id: authUserId,
                    email: email,
                    full_name: name,
                    role: 'staff',
                    org_id: profile.org_id,
                    permissions: ['clinica_vet', 'pets'], // basic permissions for vet
                    is_active: true
                })
            }
        } else if (password && !email) {
            return { success: false, message: 'Para criar login é necessário fornecer um email.' }
        }

        const insertData: any = {
            org_id: profile.org_id,
            name,
            crmv,
            cpf,
            specialty,
            phone,
            email,
            consultation_base_price,
            is_active
        }

        // Only add user_id if we created one, handling the migration column
        if (authUserId) {
            insertData.user_id = authUserId
        }

        const { error } = await supabase
            .from('veterinarians')
            .insert(insertData)

        if (error) {
            // Delete the auth user if veterinarian creation fails
            if (authUserId) {
                const supabaseAdmin = createAdminClient()
                await supabaseAdmin.auth.admin.deleteUser(authUserId)
            }
            throw error
        }

        revalidatePath('/owner/veterinary')
        return { success: true, message: 'Veterinário cadastrado com sucesso.' }
    } catch (error: any) {
        console.error('Error creating veterinarian:', error)
        return { success: false, message: error.message || 'Erro ao cadastrar veterinário.' }
    }
}

export async function updateVeterinarian(formData: FormData) {
    try {
        const supabase = await createClient()
        const id = formData.get('id') as string
        const name = formData.get('name') as string
        const crmv = formData.get('crmv') as string
        const cpf = formData.get('cpf') as string || null
        const specialty = formData.get('specialty') as string || null
        const phone = formData.get('phone') as string || null
        const email = formData.get('email') as string || null
        const consultation_base_price = parseFloat(formData.get('consultation_base_price') as string || '0')
        const is_active = formData.get('is_active') === 'on' || formData.get('is_active') === 'true'
        const password = formData.get('password') as string || null

        if (!id || !name || !crmv) return { success: false, message: 'Dados inválidos.' }

        // Fetch current veterinarian to check for user_id
        const { data: currentVet, error: fetchError } = await supabase
            .from('veterinarians')
            .select('user_id, org_id')
            .eq('id', id)
            .single()

        if (fetchError || !currentVet) throw new Error('Veterinário não encontrado.')

        let authUserId = currentVet.user_id

        // Handle password update or user creation
        if (password) {
            const supabaseAdmin = createAdminClient()
            if (authUserId) {
                // Update existing user password
                const { error: updateAuthError } = await supabaseAdmin.auth.admin.updateUserById(authUserId, {
                    password: password
                })
                if (updateAuthError) return { success: false, message: `Erro ao atualizar senha: ${updateAuthError.message}` }
            } else if (email) {
                // Create new user for existing veterinarian
                const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
                    email,
                    password,
                    email_confirm: true,
                    user_metadata: { full_name: name }
                })

                if (createError) return { success: false, message: `Erro ao criar login: ${createError.message}` }
                
                if (newUser?.user) {
                    authUserId = newUser.user.id
                    // Associate user_id with veterinarian
                    await supabase.from('veterinarians').update({ user_id: authUserId }).eq('id', id)

                    // Upsert profile for the new user
                    await supabaseAdmin.from('profiles').upsert({
                        id: authUserId,
                        email: email,
                        full_name: name,
                        role: 'staff',
                        org_id: currentVet.org_id,
                        permissions: ['clinica_vet', 'pets'],
                        is_active: true
                    })
                }
            }
        }

        const { error } = await supabase
            .from('veterinarians')
            .update({
                name,
                crmv,
                cpf,
                specialty,
                phone,
                email,
                consultation_base_price,
                is_active,
                user_id: authUserId // Update user_id in case it was just created
            })
            .eq('id', id)

        if (error) throw error

        revalidatePath('/owner/veterinary')
        return { success: true, message: 'Veterinário atualizado com sucesso.' }
    } catch (error: any) {
        console.error('Error updating veterinarian:', error)
        return { success: false, message: error.message || 'Erro ao atualizar veterinário.' }
    }
}

// ==========================================
// VET CONSULTATIONS
// ==========================================

export async function getVetConsultations(petId: string) {
    try {
        const supabase = await createClient()
        const { data, error } = await supabase
            .from('vet_consultations')
            .select(`
                id, consultation_date, reason, anamnesis, diagnosis, treatment, prescription, notes, 
                consultation_fee, discount_type, discount_percent, discount_fixed, 
                payment_status, payment_method, pet_id, is_controlled, control_number,
                veterinarians:veterinarian_id(name, crmv, cpf)
            `)
            .eq('pet_id', petId)
            .order('consultation_date', { ascending: false })

        if (error) throw error
        return data || []
    } catch (error) {
        console.error('Error fetching consultations:', error)
        return []
    }
}

export async function createVetConsultation(formData: FormData) {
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

        const pet_id = formData.get('pet_id') as string
        const veterinarian_id = formData.get('veterinarian_id') as string || null
        const consultation_date = formData.get('consultation_date') as string || new Date().toISOString()
        const reason = formData.get('reason') as string || null
        const diagnosis = formData.get('diagnosis') as string || null
        const treatment = formData.get('treatment') as string || null
        const prescription = formData.get('prescription') as string || null
        const anamnesis = formData.get('anamnesis') as string || null
        const notes = formData.get('notes') as string || null
        const is_controlled = formData.get('is_controlled') === 'true'
        const control_number = formData.get('control_number') as string || null

        const consultation_fee = parseFloat(formData.get('consultation_fee') as string || '0')
        const discount_type = formData.get('discount_type') as string || 'percent'
        const discount_percent = parseFloat(formData.get('discount_percent') as string || '0')
        const discount_fixed = parseFloat(formData.get('discount_fixed') as string || '0')
        const payment_status = formData.get('payment_status') as string || 'pending'
        const payment_method = formData.get('payment_method') as string || 'cash'

        if (!pet_id) return { success: false, message: 'Pet não informado.' }

        const { data: newConsultation, error } = await supabase
            .from('vet_consultations')
            .insert({
                org_id: profile.org_id,
                pet_id,
                veterinarian_id,
                consultation_date,
                reason,
                diagnosis,
                treatment,
                prescription,
                anamnesis,
                notes,
                consultation_fee,
                discount_type,
                discount_percent,
                discount_fixed,
                payment_status,
                payment_method,
                is_controlled,
                control_number,
                created_by: user.id
            })
            .select('id')
            .single()

        if (error) throw error

        // Registra transação financeira se já estiver pago
        if (payment_status === 'paid' && consultation_fee > 0) {
            let finalTotal = consultation_fee;
            if (discount_type === 'percent') {
                finalTotal = consultation_fee - (consultation_fee * (discount_percent / 100));
            } else {
                finalTotal = Math.max(0, consultation_fee - discount_fixed);
            }
            // Call financial transaction if necessary, or just rely on the user doing it via finance module.
            // Ideally should register income:
            await supabase.from('financial_transactions').insert({
                org_id: profile.org_id,
                type: 'income',
                category: 'Consulta Veterinária',
                amount: finalTotal,
                description: `Consulta Vet (${payment_method}) - Pet: ${pet_id}`,
                payment_method,
                created_by: user.id,
                date: new Date().toISOString(),
                reference_id: newConsultation.id,
                reference_type: 'consultation'
            });
        }

        revalidatePath('/owner/pets')
        return { success: true, message: 'Consulta registrada com sucesso.' }
    } catch (error: any) {
        console.error('Error creating consultation:', error)
        return { success: false, message: error.message || 'Erro inesperado' }
    }
}

export async function updateVetConsultation(formData: FormData) {
    try {
        const supabase = await createClient()
        const id = formData.get('id') as string
        if (!id) return { success: false, message: 'ID não informado' }

        const veterinarian_id = formData.get('veterinarian_id') as string || null
        const consultation_date = formData.get('consultation_date') as string
        const reason = formData.get('reason') as string || null
        const diagnosis = formData.get('diagnosis') as string || null
        const treatment = formData.get('treatment') as string || null
        const prescription = formData.get('prescription') as string || null
        const anamnesis = formData.get('anamnesis') as string || null
        const notes = formData.get('notes') as string || null
        const is_controlled = formData.get('is_controlled') === 'true'
        const control_number = formData.get('control_number') as string || null
        const consultation_fee = parseFloat(formData.get('consultation_fee') as string || '0')
        const discount_type = formData.get('discount_type') as string || 'percent'
        const discount_percent = parseFloat(formData.get('discount_percent') as string || '0')
        const discount_fixed = parseFloat(formData.get('discount_fixed') as string || '0')
        const payment_status = formData.get('payment_status') as string
        const payment_method = formData.get('payment_method') as string

        const { error } = await supabase
            .from('vet_consultations')
            .update({
                veterinarian_id,
                consultation_date,
                reason,
                diagnosis,
                treatment,
                prescription,
                anamnesis,
                notes,
                consultation_fee,
                discount_type,
                discount_percent,
                discount_fixed,
                payment_status,
                payment_method,
                is_controlled,
                control_number
            })
            .eq('id', id)

        if (error) throw error

        revalidatePath('/owner/pets')
        return { success: true, message: 'Consulta atualizada com sucesso.' }
    } catch (error: any) {
        return { success: false, message: error.message }
    }
}

export async function updateConsultationPayment(id: string, obj: { payment_status: 'paid' | 'pending' }) {
    try {
        const supabase = await createClient()
        const { error } = await supabase
            .from('vet_consultations')
            .update({ payment_status: obj.payment_status })
            .eq('id', id)

        if (error) throw error
        revalidatePath('/owner/pets')
        return { success: true, message: 'Status atualizado com sucesso.' }
    } catch (error: any) {
        return { success: false, message: error.message || 'Erro ao atualizar.' }
    }
}

export async function deleteVetConsultation(id: string) {
    try {
        const supabase = await createClient()
        const { error } = await supabase
            .from('vet_consultations')
            .delete()
            .eq('id', id)

        if (error) throw error
        revalidatePath('/owner/pets')
        return { success: true, message: 'Consulta excluída com sucesso.' }
    } catch (error: any) {
        return { success: false, message: error.message || 'Erro ao excluir consulta.' }
    }
}



// ==========================================
// VET RECORDS (Prontuários)
// ==========================================

export async function getVetRecords(petId: string) {
    try {
        const supabase = await createClient()
        const { data, error } = await supabase
            .from('vet_records')
            .select(`
                id, record_date, title, content, pet_id,
                veterinarians:veterinarian_id(name)
            `)
            .eq('pet_id', petId)
            .order('record_date', { ascending: false })

        if (error) throw error
        return data || []
    } catch (error) {
        return []
    }
}

export async function createVetRecord(formData: FormData) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return { success: false, message: 'Não autorizado' }

        const { data: profile } = await supabase
            .from('profiles')
            .select('org_id')
            .eq('id', user.id)
            .single()

        const pet_id = formData.get('pet_id') as string
        const veterinarian_id = formData.get('veterinarian_id') as string || null
        const consultation_id = formData.get('consultation_id') as string || null
        const record_date = formData.get('record_date') as string || new Date().toISOString()
        const title = formData.get('title') as string
        const content = formData.get('content') as string

        if (!pet_id || !title || !content) return { success: false, message: 'Preencha os campos obrigatórios.' }

        const { error } = await supabase
            .from('vet_records')
            .insert({
                org_id: profile?.org_id,
                pet_id,
                veterinarian_id,
                consultation_id,
                record_date,
                title,
                content,
                created_by: user.id
            })

        if (error) throw error
        revalidatePath('/owner/pets')
        return { success: true, message: 'Prontuário salvo.' }
    } catch (error: any) {
        return { success: false, message: error.message }
    }
}


// ==========================================
// VET EXAMS & TYPES
// ==========================================

export async function getVetExamTypes() {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return []

        const { data: profile } = await supabase
            .from('profiles')
            .select('org_id')
            .eq('id', user.id)
            .single()

        if (!profile?.org_id) return []

        const { data, error } = await supabase
            .from('vet_exam_types')
            .select('*')
            .eq('org_id', profile.org_id)
            .eq('is_active', true)
            .order('name')

        if (error) throw error
        return data || []
    } catch (error) {
        return []
    }
}

export async function createVetExamType(formData: FormData) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return { success: false, message: 'Não autorizado' }
        const { data: profile } = await supabase.from('profiles').select('org_id').eq('id', user.id).single()

        const name = formData.get('name') as string
        const base_price = parseFloat(formData.get('base_price') as string || '0')
        const description = formData.get('description') as string || null

        if (!name) return { success: false, message: 'Nome obrigatório' }

        const { error } = await supabase.from('vet_exam_types').insert({
            org_id: profile?.org_id,
            name,
            base_price,
            description,
            is_active: true
        })

        if (error) throw error
        revalidatePath('/owner/veterinary')
        return { success: true, message: 'Tipo de exame cadastrado.' }
    } catch (error: any) {
        return { success: false, message: error.message }
    }
}

export async function deleteVetExamType(id: string) {
    try {
        const supabase = await createClient()
        const { error } = await supabase.from('vet_exam_types').update({ is_active: false }).eq('id', id)
        if (error) throw error
        revalidatePath('/owner/veterinary')
        return { success: true, message: 'Desativado.' }
    } catch (error) {
        return { success: false, message: 'Erro ao desativar.' }
    }
}

export async function getVetExams(petId: string) {
    try {
        const supabase = await createClient()
        const { data, error } = await supabase
            .from('vet_exams')
            .select(`
                id, exam_date, exam_type_name, result_notes, file_url, price, 
                discount_type, discount_percent, discount_fixed, payment_status, payment_method,
                veterinarians:veterinarian_id(name)
            `)
            .eq('pet_id', petId)
            .order('exam_date', { ascending: false })

        if (error) throw error
        return data || []
    } catch (error) {
        return []
    }
}

export async function createVetExam(formData: FormData) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return { success: false, message: 'Não autorizado' }

        const { data: profile } = await supabase.from('profiles').select('org_id').eq('id', user.id).single()

        const pet_id = formData.get('pet_id') as string
        const veterinarian_id = formData.get('veterinarian_id') as string || null
        const exam_type_id = formData.get('exam_type_id') as string || null
        const exam_type_name = formData.get('exam_type_name') as string
        const exam_date = formData.get('exam_date') as string || new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
        const result_notes = formData.get('result_notes') as string || null

        const price = parseFloat(formData.get('price') as string || '0')
        const discount_type = formData.get('discount_type') as string || 'percent'
        const discount_percent = parseFloat(formData.get('discount_percent') as string || '0')
        const discount_fixed = parseFloat(formData.get('discount_fixed') as string || '0')
        const payment_status = formData.get('payment_status') as string || 'pending'
        const payment_method = formData.get('payment_method') as string || 'cash'

        // Handle file upload manually before coming here, or here if simple
        const file_url = formData.get('file_url') as string || null

        if (!pet_id || !exam_type_name) return { success: false, message: 'Campos obrigatórios faltando.' }

        const { error } = await supabase
            .from('vet_exams')
            .insert({
                org_id: profile?.org_id,
                pet_id,
                veterinarian_id,
                exam_type_id,
                exam_type_name,
                exam_date,
                result_notes,
                file_url,
                price,
                discount_percent,
                payment_status,
                created_by: user.id
            })

        if (error) throw error

        if (payment_status === 'paid' && price > 0) {
            let finalTotal = price;
            if (discount_type === 'percent') {
                finalTotal = price - (price * (discount_percent / 100));
            } else {
                finalTotal = Math.max(0, price - discount_fixed);
            }
            await supabase.from('financial_transactions').insert({
                org_id: profile?.org_id,
                type: 'income',
                category: 'Exame Veterinário',
                amount: finalTotal,
                description: `Exame (${exam_type_name}) [${payment_method}] - Pet: ${pet_id}`,
                payment_method,
                created_by: user.id,
                date: new Date().toISOString()
            });
        }

        revalidatePath('/owner/pets')
        return { success: true, message: 'Exame registrado com sucesso.' }
    } catch (error: any) {
        return { success: false, message: error.message }
    }
}

export async function updateExamPayment(id: string, obj: { payment_status: 'paid' | 'pending', payment_method?: string }) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return { success: false, message: 'Não autorizado' }

        const { data: profile } = await supabase.from('profiles').select('org_id').eq('id', user.id).single()

        // Busca os dados completos do exame antes de atualizar
        const { data: exam, error: examError } = await supabase
            .from('vet_exams')
            .select('id, pet_id, exam_type_name, price, discount_percent, org_id')
            .eq('id', id)
            .single()

        if (examError || !exam) return { success: false, message: 'Exame não encontrado' }

        const finalMethod = obj.payment_method || 'cash'

        const { error } = await supabase
            .from('vet_exams')
            .update({ payment_status: obj.payment_status })
            .eq('id', id)

        if (error) throw error

        // Registrar transação financeira ao marcar como PAGO
        if (obj.payment_status === 'paid' && exam.price > 0) {
            let finalTotal = exam.price
            if (exam.discount_percent) {
                finalTotal = exam.price - (exam.price * ((exam.discount_percent ?? 0) / 100))
            }

            await supabase.from('financial_transactions').insert({
                org_id: exam.org_id || profile?.org_id,
                type: 'income',
                category: 'Exame Veterinário',
                amount: finalTotal,
                description: `Exame (${exam.exam_type_name}) [${finalMethod}] - Pet: ${exam.pet_id}`,
                payment_method: finalMethod,
                created_by: user.id,
                date: new Date().toISOString(),
                reference_id: exam.id,
                reference_type: 'exam'
            })
        }

        // Remover transação financeira ao desfazer pagamento
        if (obj.payment_status === 'pending') {
            await supabase
                .from('financial_transactions')
                .delete()
                .eq('reference_id', id)
                .eq('reference_type', 'exam')
        }

        revalidatePath('/owner/pets')
        return { success: true, message: 'Status atualizado com sucesso.' }
    } catch (error: any) {
        return { success: false, message: error.message || 'Erro ao atualizar.' }
    }
}

export async function deleteVetExam(id: string) {
    try {
        const supabase = await createClient()
        // could try to delete file here too, but simple DB deletion is first step
        const { error } = await supabase.from('vet_exams').delete().eq('id', id)
        if (error) throw error
        revalidatePath('/owner/pets')
        return { success: true, message: 'Exame removido com sucesso.' }
    } catch (error: any) {
        return { success: false, message: 'Erro ao remover exame.' }
    }
}

export async function registerCurrentAdminAsVet(formData: FormData) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return { success: false, message: 'Não autorizado.' }

        const { data: profile } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .single()

        if (!profile?.org_id) return { success: false, message: 'Organização não encontrada.' }

        const crmv = formData.get('crmv') as string
        const cpf = formData.get('cpf') as string || null
        const specialty = formData.get('specialty') as string || null

        if (!crmv) return { success: false, message: 'CRMV é obrigatório.' }

        // Check if already registered
        const { data: existing } = await supabase
            .from('veterinarians')
            .select('id')
            .eq('user_id', user.id)
            .maybeSingle()

        if (existing) {
            // Se já existe, atualiza os dados
            const { error } = await supabase
                .from('veterinarians')
                .update({
                    crmv,
                    cpf,
                    specialty
                })
                .eq('id', existing.id)

            if (error) throw error

            revalidatePath('/owner/profile')
            revalidatePath('/owner/veterinary')
            return { success: true, message: 'Perfil profissional atualizado com sucesso!' }
        }

        const { error } = await supabase
            .from('veterinarians')
            .insert({
                org_id: profile.org_id,
                user_id: user.id,
                name: profile.full_name || user.email,
                crmv,
                cpf,
                specialty,
                phone: profile.phone,
                email: user.email,
                is_active: true
            })

        if (error) throw error

        revalidatePath('/owner/profile')
        revalidatePath('/owner/veterinary')
        return { success: true, message: 'Perfil de veterinário ativado com sucesso!' }
    } catch (error: any) {
        console.error('Error registering admin as vet:', error)
        return { success: false, message: error.message || 'Erro ao ativar perfil.' }
    }
}

// ==========================================
// VET DASHBOARD / LISTING
// ==========================================

export async function getVetDashboardAppointments() {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return []

        const { data: profile } = await supabase.from('profiles').select('org_id, role').eq('id', user.id).single()
        if (!profile?.org_id) return []

        // Fetch category ID for Clínica Veterinária
        const { data: category } = await supabase.from('service_categories').select('id').eq('name', 'Clínica Veterinária').single()
        if (!category) return []

        let query = supabase
            .from('appointments')
            .select(`
                id, scheduled_at, status, final_price, calculated_price, payment_status, notes,
                pets (id, name, species, breed, customers (id, name, email, phone_1)),
                services (id, name, base_price)
            `)
            .eq('service_category_id', category.id)
            .eq('org_id', profile.org_id)
            .not('status', 'in', '("canceled","cancelled")')

        // Limiting date bounds to decrease query payload and improve DB speed
        const now = new Date()
        const cutOffPast = new Date(now)
        cutOffPast.setDate(now.getDate() - 45)
        const cutOffFuture = new Date(now)
        cutOffFuture.setDate(now.getDate() + 45)

        query = query.gte('scheduled_at', cutOffPast.toISOString())
        query = query.lte('scheduled_at', cutOffFuture.toISOString())
        query = query.order('scheduled_at', { ascending: true })

        const { data, error } = await query
        if (error) throw error

        // Also fetch any existing consultations for these appointments to know which ones are "Iniciadas"
        const apptIds = data?.map(d => d.id) || []
        const { data: consultations } = await supabase
            .from('vet_consultations')
            .select('id, appointment_id, veterinarian_id, veterinarians(name)')
            .in('appointment_id', apptIds)

        const apptsWithConsultation = data?.map(appt => {
            const consultation = consultations?.find(c => c.appointment_id === appt.id)
            const vetObj = Array.isArray(consultation?.veterinarians) 
                ? consultation?.veterinarians[0] 
                : consultation?.veterinarians

            return {
                ...appt,
                has_consultation: !!consultation,
                consultation_id: consultation?.id,
                veterinarian_name: (vetObj as any)?.name || null
            }
        })

        return apptsWithConsultation || []
    } catch (error) {
        console.error('Error fetching vet dashboard appointments:', error)
        return []
    }
}

export async function autosaveVetConsultation(id: string, field: string, value: any) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return { success: false, message: 'Não autorizado' }

        // Buscar a consulta e o veterinário responsável
        const { data: consultation } = await supabase
            .from('vet_consultations')
            .select('veterinarian_id')
            .eq('id', id)
            .single()

        // Buscar o veterinário do usuário logado
        const { data: vet } = await supabase
            .from('veterinarians')
            .select('id')
            .eq('user_id', user.id)
            .maybeSingle()

        // Se a consulta já tiver um veterinário atribuído e for diferente do logado, barra a edição
        if (consultation?.veterinarian_id && consultation.veterinarian_id !== vet?.id) {
            return { success: false, message: 'Você não tem permissão para alterar esta consulta.' }
        }

        const { error } = await supabase
            .from('vet_consultations')
            .update({ [field]: value, updated_at: new Date().toISOString() })
            .eq('id', id)

        if (error) throw error
        return { success: true }
    } catch (error: any) {
        return { success: false, message: error.message }
    }
}

export async function startConsultation(appointmentId: string) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return { success: false, message: 'Não autorizado' }

        // Fetch appointment details
        const { data: appt, error: apptError } = await supabase
            .from('appointments')
            .select(`
                *,
                pets (id, name),
                services (id, name, base_price)
            `)
            .eq('id', appointmentId)
            .single()

        if (apptError || !appt) return { success: false, message: 'Agendamento não encontrado' }

        // Fetch organization and role
        const { data: profile } = await supabase.from('profiles').select('org_id, role').eq('id', user.id).single()
        if (!profile?.org_id) return { success: false, message: 'Organização não encontrada' }

        // Fetch current veterinarian account for this user
        const { data: vet } = await supabase
            .from('veterinarians')
            .select('id')
            .eq('user_id', user.id)
            .single()

        const supabaseAdmin = createAdminClient()

        // Check if consultation record already exists for this appointment
        const { data: existing } = await supabaseAdmin
            .from('vet_consultations')
            .select(`
                *,
                pets (
                    id, name, species, breed,
                    customers (id, name, cpf, cpf_cnpj, address, neighborhood, city, email, phone_1)
                )
            `)
            .eq('appointment_id', appointmentId)
            .maybeSingle()

        if (existing) {
            // Ensure multi-tenant security: check if belongs to the same organization
            if (existing.org_id !== profile?.org_id) {
                return { success: false, message: 'Acesso negado. Este prontuário pertence a outra empresa.' }
            }

            // Se a consulta não está finalizada, apenas o veterinário responsável ou administradores podem acessar
            const isFinished = appt.status === 'done'
            const isOwner = existing.veterinarian_id === vet?.id
            const isAdmin = ['admin', 'owner', 'superadmin'].includes(profile?.role || '')

            if (!isFinished && !isOwner && !isAdmin) {
                return { 
                    success: false, 
                    message: 'Este prontuário ainda está indisponível. O atendimento está em andamento e só pode ser acessado pelo veterinário responsável ou administradores.' 
                }
            }

            return { success: true, data: existing }
        }

        // Create new consultation record
        const { data: newConsultation, error: insertError } = await supabase
            .from('vet_consultations')
            .insert({
                org_id: profile.org_id,
                pet_id: appt.pet_id,
                veterinarian_id: vet?.id || null,
                appointment_id: appointmentId,
                consultation_date: appt.scheduled_at,
                reason: appt.notes || appt.services?.name,
                consultation_fee: appt.final_price || appt.calculated_price || 0,
                payment_status: appt.payment_status || 'pending',
                payment_method: appt.payment_method || 'cash',
                created_by: user.id
            })
            .select(`
                *,
                pets (
                    id, name, species, breed,
                    customers (id, name, cpf, cpf_cnpj, address, neighborhood, city, email, phone_1)
                )
            `)
            .single()

        if (insertError) throw insertError

        // Update appointment status to in_progress if it was confirmed/pending
        if (appt.status !== 'in_progress' && appt.status !== 'done') {
            await supabase.from('appointments').update({ status: 'in_progress', actual_check_in: new Date().toISOString() }).eq('id', appointmentId)
        }

        return { success: true, data: newConsultation }
    } catch (error: any) {
        console.error('Error starting consultation:', error)
        return { success: false, message: error.message }
    }
}

export async function finishVetConsultation(appointmentId: string) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return { success: false, message: 'Não autorizado' }

        // Buscar a consulta vinculada
        const { data: consultation } = await supabase
            .from('vet_consultations')
            .select('veterinarian_id')
            .eq('appointment_id', appointmentId)
            .maybeSingle()

        // Buscar o veterinário logado
        const { data: vet } = await supabase
            .from('veterinarians')
            .select('id')
            .eq('user_id', user.id)
            .maybeSingle()

        // Se a consulta já tiver um veterinário atribuído e for diferente do logado, barra a finalização
        if (consultation?.veterinarian_id && consultation.veterinarian_id !== vet?.id) {
            return { success: false, message: 'Você não tem permissão para finalizar esta consulta.' }
        }

        const { error } = await supabase
            .from('appointments')
            .update({
                status: 'done',
                actual_check_out: new Date().toISOString()
            })
            .eq('id', appointmentId)

        if (error) throw error
        return { success: true, message: 'Consulta finalizada com sucesso!' }
    } catch (error: any) {
        console.error('Error finishing consultation:', error)
        return { success: false, message: error.message }
    }
}

export async function createBlankConsultation(petId: string) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return { success: false, message: 'Não autorizado' }

        const { data: profile } = await supabase.from('profiles').select('org_id').eq('id', user.id).single()
        if (!profile?.org_id) return { success: false, message: 'Org não encontrada' }

        const { data: vet } = await supabase.from('veterinarians').select('id').eq('user_id', user.id).single()

        const { data, error } = await supabase
            .from('vet_consultations')
            .insert({
                org_id: profile.org_id,
                pet_id: petId,
                veterinarian_id: vet?.id || null,
                consultation_date: new Date().toISOString(),
                payment_status: 'pending',
                created_by: user.id
            })
            .select()
            .single()

        if (error) throw error
        return { success: true, data }
    } catch (error: any) {
        return { success: false, message: error.message }
    }
}

// ==========================================
// VET ALERTS (Integração Operacional)
// ==========================================

export async function createVetAlert({
    petId,
    appointmentId,
    observation,
    notifyTutor = true
}: {
    petId: string,
    appointmentId?: string,
    observation: string,
    notifyTutor?: boolean
}) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return { success: false, message: 'Não autorizado' }

        const { data: profile } = await supabase.from('profiles').select('org_id, full_name').eq('id', user.id).single()
        if (!profile?.org_id) return { success: false, message: 'Org não encontrada' }

        const adminSupabase = createAdminClient()
        
        // Fetch Pet Details and Customer Data for Notification
        // We use adminSupabase here to bypass potential RLS restrictions that might block staff from reading full customer phone data
        const { data: pet, error: petError } = await adminSupabase
            .from('pets')
            .select('name, customers(name, phone_1, phone_2)')
            .eq('id', petId)
            .single()

        if (petError) {
            console.error('VET ALERT: Erro ao buscar dados do pet/tutor para notificação:', petError)
        }

        // 1. Check if an alert already exists for this appointment
        let alert;
        if (appointmentId) {
            const { data: existing } = await supabase
                .from('vet_alerts')
                .select('*')
                .eq('appointment_id', appointmentId)
                .maybeSingle()

            if (existing) {
                const { data: updated, error: updateError } = await supabase
                    .from('vet_alerts')
                    .update({
                        observation,
                        status: 'pending',
                        updated_at: new Date().toISOString()
                    })
                    .eq('id', existing.id)
                    .select()
                    .single()

                if (updateError) throw updateError
                alert = updated
            }
        }

        if (!alert) {
            // 2. Insert alert in database
            const { data: inserted, error } = await supabase
                .from('vet_alerts')
                .insert({
                    org_id: profile.org_id,
                    pet_id: petId,
                    appointment_id: appointmentId || null,
                    observation,
                    status: 'pending',
                    created_by: user.id
                })
                .select()
                .single()

            if (error) throw error
            alert = inserted
        }

        // 2. Revalidate Relevant Paths
        revalidatePath('/owner/consultas')
        revalidatePath('/owner/pets')
        if (appointmentId) {
            revalidatePath('/owner/banho-tosa')
            revalidatePath('/owner/creche')
        }

        let whatsappSuccess = true
        let whatsappError = ''
        
        // 3. Trigger WhatsApp Message via Multi-tenant Router
        if (notifyTutor) {
            try {
                const petName = pet?.name || 'seu pet'
                const customerData = Array.isArray(pet?.customers) ? pet.customers[0] : pet?.customers;
                const tutorName = getFirstName((customerData as any)?.name)
                const phoneRaw = getBestWhatsAppPhone((customerData as any)?.phone_1, (customerData as any)?.phone_2)

                if (phoneRaw && phoneRaw.replace(/\D/g, '').length >= 8) {
                    const messageString = `Olá, ${tutorName}! 🐾\nNossa equipe de atendimento notou algo importante durante a visita do ${petName}: "${observation}".\n\nNossa equipe veterinária já foi sinalizada. Gostaria de agendar uma consulta para o(a) ${petName} ou falar com um de nossos especialistas?`
                    
                    const waRes = await sendWhatsAppMessage(profile.org_id, phoneRaw, messageString)
                    whatsappSuccess = waRes.success
                    whatsappError = waRes.error || ''
                    
                    if (!waRes.success) {
                       console.error('VET ALERT: Failed to send WhatsApp message via Router:', waRes.error)
                    } else {
                       console.log('VET ALERT: WhatsApp message sent successfully via Router.')
                    }
                } else {
                    whatsappSuccess = false
                    whatsappError = 'Telefone do tutor ausente ou inválido.'
                }
            } catch (err: any) {
                whatsappSuccess = false
                whatsappError = err.message
            }
        }

        revalidatePath('/owner/consultas') // Refresh vet dashboard
        
        return { 
            success: true, 
            message: whatsappSuccess ? 'Alerta registrado e enviado para o tutor!' : `Alerta registrado, mas houve erro no WhatsApp: ${whatsappError}`, 
            id: alert.id 
        }

    } catch (error: any) {
        console.error('Error creating vet alert:', error)
        return { success: false, message: error.message }
    }
}

export async function getPendingVetAlerts() {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return []

        const adminSupabase = await createAdminClient()
        const { data: profile } = await supabase.from('profiles').select('org_id').eq('id', user.id).single()

        if (!profile?.org_id) {
            console.log('VET DASH: User profile missing org_id for user', user.id)
            return []
        }

        console.log('VET DASH: Fetching pending alerts for org', profile.org_id)

        const { data, error } = await adminSupabase
            .from('vet_alerts')
            .select(`
                id, observation, status, created_at,
                pets (
                    id, name, species, breed,
                    customers ( name )
                )
            `)
            .eq('org_id', profile.org_id)
            .eq('status', 'pending')
            .order('created_at', { ascending: false })

        if (error) {
            console.error("VET DASH: Erro crítico na busca de alertas:", error)
            // Tenta busca ultra-simples se a complexa falhar
            const { data: simpleData } = await adminSupabase
                .from('vet_alerts')
                .select('id, observation, status, created_at')
                .eq('org_id', profile.org_id)
                .eq('status', 'pending')

            if (simpleData && simpleData.length > 0) {
                console.log('VET DASH: Busca simples funcionou, retornando dados parciais.')
                return simpleData as any[]
            }
            return []
        }

        console.log(`VET DASH: Found ${data?.length || 0} pending alerts`)
        return (data as any[]) || []
    } catch (error) {
        console.error('Error fetching pending vet alerts:', error)
        return []
    }
}

export async function getVetAlertsByPet(petId: string) {
    try {
        const supabase = await createClient()
        const { data, error } = await supabase
            .from('vet_alerts')
            .select(`
                id, observation, status, created_at,
                pets ( id, name, species, breed, customers(name) )
            `)
            .eq('pet_id', petId)
            .order('created_at', { ascending: false })

        if (error) throw error
        return data || []
    } catch (error) {
        console.error('Error fetching vet alerts by pet:', error)
        return []
    }
}

export async function getVetAlertsByAppointment(appointmentId: string) {
    try {
        const supabase = await createClient()
        const { data, error } = await supabase
            .from('vet_alerts')
            .select(`
                id, observation, status, created_at
            `)
            .eq('appointment_id', appointmentId)
            .order('created_at', { ascending: false })

        if (error) throw error
        return data || []
    } catch (error) {
        console.error('Error fetching vet alerts by appt:', error)
        return []
    }
}

export async function updateVetAlertStatus(alertId: string, status: 'pending' | 'read' | 'scheduled') {
    try {
        const supabase = await createClient()
        const { error } = await supabase
            .from('vet_alerts')
            .update({ status, updated_at: new Date().toISOString() })
            .eq('id', alertId)

        if (error) throw error

        revalidatePath('/owner/consultas')
        return { success: true, message: 'Status do alerta atualizado!' }
    } catch (error: any) {
        return { success: false, message: error.message }
    }
}

export async function saveVetAlertObservation(appointmentId: string, petId: string, observation: string) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return { success: false, message: 'Não autorizado' }

        const { data: profile } = await supabase.from('profiles').select('org_id').eq('id', user.id).single()
        if (!profile?.org_id) return { success: false, message: 'Org não encontrada' }

        const { data: existing } = await supabase
            .from('vet_alerts')
            .select('id')
            .eq('appointment_id', appointmentId)
            .maybeSingle()

        if (existing) {
            const { error } = await supabase
                .from('vet_alerts')
                .update({ observation, updated_at: new Date().toISOString() })
                .eq('id', existing.id)
            if (error) throw error
        } else {
            const { error } = await supabase
                .from('vet_alerts')
                .insert({
                    org_id: profile.org_id,
                    pet_id: petId,
                    appointment_id: appointmentId,
                    observation,
                    status: 'pending',
                    created_by: user.id
                })
            if (error) throw error
        }

        return { success: true }
    } catch (error: any) {
        console.error('Error autosaving vet alert:', error)
        return { success: false, message: error.message }
    }
}

export async function getOrganizationLogo() {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return null

        const { data: profile } = await supabase
            .from('profiles')
            .select('org_id')
            .eq('id', user.id)
            .single()

        if (!profile?.org_id) return null

        const { data: org } = await supabase
            .from('organizations')
            .select('logo_url')
            .eq('id', profile.org_id)
            .single()

        return org?.logo_url || null
    } catch (error) {
        console.error('Error fetching org logo:', error)
        return null
    }
}

export async function createPrescription(formData: FormData) {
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

        const pet_id = formData.get('pet_id') as string
        const veterinarian_id = formData.get('veterinarian_id') as string || null
        const consultation_id = formData.get('consultation_id') as string || null
        const prescription_text = formData.get('prescription_text') as string
        const is_controlled = formData.get('is_controlled') === 'true'
        const control_number = formData.get('control_number') as string || null

        if (!pet_id) return { success: false, message: 'Pet não informado.' }
        if (!prescription_text) return { success: false, message: 'Texto da receita não informado.' }

        const { data, error } = await supabase
            .from('vet_prescriptions')
            .insert({
                org_id: profile.org_id,
                pet_id,
                veterinarian_id,
                consultation_id,
                is_controlled,
                control_number,
                prescription_text
            })
            .select('id')
            .single()

        if (error) throw error

        revalidatePath('/owner/pets')
        revalidatePath('/owner/consultas')
        return { success: true, message: 'Receita salva com sucesso!', data }
    } catch (error: any) {
        console.error('Error creating prescription:', error)
        return { success: false, message: error.message }
    }
}

export async function getPrescriptionsByPet(petId: string) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return { success: false, message: 'Não autorizado', data: [] }

        const { data, error } = await supabase
            .from('vet_prescriptions')
            .select(`
                *,
                veterinarians(name, crmv)
            `)
            .eq('pet_id', petId)
            .order('created_at', { ascending: false })

        if (error) throw error
        return { success: true, data }
    } catch (error: any) {
        console.error('Error fetching prescriptions:', error)
        return { success: false, message: error.message, data: [] }
    }
}

export async function deletePrescription(id: string) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return { success: false, message: 'Não autorizado' }

        const { error } = await supabase
            .from('vet_prescriptions')
            .delete()
            .eq('id', id)

        if (error) throw error

        revalidatePath('/owner/pets')
        return { success: true, message: 'Receita excluída com sucesso!' }
    } catch (error: any) {
        console.error('Error deleting prescription:', error)
        return { success: false, message: error.message }
    }
}

export async function generateNextControlNumber() {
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

        // Faremos uma transação segura:
        // 1. Obter o último número e o estado da clínica
        const { data: org, error: orgError } = await supabase
            .from('organizations')
            .select('last_controlled_prescription_number, city')
            .eq('id', profile.org_id)
            .single()

        if (orgError) throw orgError

        const nextNum = (org.last_controlled_prescription_number || 0) + 1

        // 2. Incrementar no banco
        const { error: updateError } = await supabase
            .from('organizations')
            .update({ last_controlled_prescription_number: nextNum })
            .eq('id', profile.org_id)

        if (updateError) throw updateError

        // 3. Montar o número no formato EX: UF-ANO-SEQUENCIAL (ex: SP-2026-00001)
        const currentYear = new Date().getFullYear()
        const formattedNum = String(nextNum).padStart(5, '0')
        const controlNumber = `RC-${currentYear}-${formattedNum}`

        return { success: true, controlNumber }
    } catch (error: any) {
        console.error('Error generating control number:', error)
        return { success: false, message: error.message }
    }
}

export async function getOrganizationDetails() {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return null

        const { data: profile } = await supabase
            .from('profiles')
            .select('org_id')
            .eq('id', user.id)
            .single()

        if (!profile?.org_id) return null

        const { data: org } = await supabase
            .from('organizations')
            .select('name, logo_url, mapa_registration, phone, city')
            .eq('id', profile.org_id)
            .single()

        return org || null
    } catch (error) {
        console.error('Error fetching org details:', error)
        return null
    }
}
