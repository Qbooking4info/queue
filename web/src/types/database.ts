export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      // â”€â”€ Hand-written, 2026-11-29 â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
      // The seven tables added by 20261129000001_adherence_readings_sharing_
      // caregivers.sql. Written by hand before that migration was applied,
      // because the Supabase type generator reads the LIVE schema.
      //
      // APPLIED 2026-12-04, and these blocks were then checked against the real
      // schema rather than overwritten: `supabase gen types --remote` was
      // generated and compared column by column. All seven tables came back
      // IDENTICAL -- every column name and every type -- and the whole file
      // agrees with the live database on all 85 tables, so it was left as it
      // is. Regenerating would have been a formatting-only churn of about
      // 12,800 lines. No longer hand-written in the sense of unverified.
      patient_readings: {
        Row: {
          created_at: string
          id: string
          kind: string
          note: string | null
          patient_id: string
          recorded_by: string | null
          source: string
          taken_at: string
          taken_on: string
          task_id: string | null
          unit: string
          value: number
          value2: number | null
        }
        Insert: {
          created_at?: string
          id?: string
          kind: string
          note?: string | null
          patient_id: string
          recorded_by?: string | null
          source?: string
          taken_at?: string
          taken_on?: string
          task_id?: string | null
          unit: string
          value: number
          value2?: number | null
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          note?: string | null
          patient_id?: string
          recorded_by?: string | null
          source?: string
          taken_at?: string
          taken_on?: string
          task_id?: string | null
          unit?: string
          value?: number
          value2?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "patient_readings_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },          {
            foreignKeyName: "patient_readings_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "care_plan_tasks"
            referencedColumns: ["id"]
          },          {
            foreignKeyName: "patient_readings_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_responses: {
        Row: {
          appointment_id: string
          created_at: string
          id: string
          intent: string
          reason: string | null
          responded_by: string | null
        }
        Insert: {
          appointment_id: string
          created_at?: string
          id?: string
          intent: string
          reason?: string | null
          responded_by?: string | null
        }
        Update: {
          appointment_id?: string
          created_at?: string
          id?: string
          intent?: string
          reason?: string | null
          responded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "appointment_responses_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },          {
            foreignKeyName: "appointment_responses_responded_by_fkey"
            columns: ["responded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_reminders: {
        Row: {
          appointment_id: string
          id: string
          kind: string
          notification_id: string | null
          sent_at: string
          sent_via: string[]
        }
        Insert: {
          appointment_id: string
          id?: string
          kind: string
          notification_id?: string | null
          sent_at?: string
          sent_via?: string[]
        }
        Update: {
          appointment_id?: string
          id?: string
          kind?: string
          notification_id?: string | null
          sent_at?: string
          sent_via?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "appointment_reminders_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },          {
            foreignKeyName: "appointment_reminders_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      care_progress_shares: {
        Row: {
          accepted_at: string | null
          created_at: string
          ended_at: string | null
          ended_by: string | null
          expires_at: string
          id: string
          invited_at: string
          note: string | null
          patient_id: string
          recipient_id: string
          relation: string | null
          scope: string
          status: string
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string
          ended_at?: string | null
          ended_by?: string | null
          expires_at?: string
          id?: string
          invited_at?: string
          note?: string | null
          patient_id: string
          recipient_id: string
          relation?: string | null
          scope?: string
          status?: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          ended_at?: string | null
          ended_by?: string | null
          expires_at?: string
          id?: string
          invited_at?: string
          note?: string | null
          patient_id?: string
          recipient_id?: string
          relation?: string | null
          scope?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "care_progress_shares_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },          {
            foreignKeyName: "care_progress_shares_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },          {
            foreignKeyName: "care_progress_shares_ended_by_fkey"
            columns: ["ended_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      care_progress_share_events: {
        Row: {
          actor_id: string | null
          at: string
          event: string
          id: string
          patient_id: string | null
          recipient_id: string | null
          scope: string | null
          share_id: string | null
        }
        Insert: {
          actor_id?: string | null
          at?: string
          event: string
          id?: string
          patient_id?: string | null
          recipient_id?: string | null
          scope?: string | null
          share_id?: string | null
        }
        Update: {
          actor_id?: string | null
          at?: string
          event?: string
          id?: string
          patient_id?: string | null
          recipient_id?: string | null
          scope?: string | null
          share_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "care_progress_share_events_share_id_fkey"
            columns: ["share_id"]
            isOneToOne: false
            referencedRelation: "care_progress_shares"
            referencedColumns: ["id"]
          },
        ]
      }
      caregivers: {
        Row: {
          caregiver_code: string
          created_at: string
          id: string
          is_active: boolean
          kind: string
          qualification: string | null
          updated_at: string
          user_id: string
          verification: string
        }
        Insert: {
          caregiver_code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          kind?: string
          qualification?: string | null
          updated_at?: string
          user_id: string
          verification?: string
        }
        Update: {
          caregiver_code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          kind?: string
          qualification?: string | null
          updated_at?: string
          user_id?: string
          verification?: string
        }
        Relationships: [
          {
            foreignKeyName: "caregivers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      caregiver_assignments: {
        Row: {
          accepted_at: string | null
          caregiver_id: string
          client_id: string
          created_at: string
          ended_at: string | null
          ended_by: string | null
          id: string
          invited_at: string
          invited_by: string
          note: string | null
          relationship: string | null
          scope: string
          status: string
        }
        Insert: {
          accepted_at?: string | null
          caregiver_id: string
          client_id: string
          created_at?: string
          ended_at?: string | null
          ended_by?: string | null
          id?: string
          invited_at?: string
          invited_by: string
          note?: string | null
          relationship?: string | null
          scope?: string
          status?: string
        }
        Update: {
          accepted_at?: string | null
          caregiver_id?: string
          client_id?: string
          created_at?: string
          ended_at?: string | null
          ended_by?: string | null
          id?: string
          invited_at?: string
          invited_by?: string
          note?: string | null
          relationship?: string | null
          scope?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "caregiver_assignments_caregiver_id_fkey"
            columns: ["caregiver_id"]
            isOneToOne: false
            referencedRelation: "caregivers"
            referencedColumns: ["id"]
          },          {
            foreignKeyName: "caregiver_assignments_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },          {
            foreignKeyName: "caregiver_assignments_ended_by_fkey"
            columns: ["ended_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_audit_log: {
        Row: {
          action: string
          actor_auth_id: string
          actor_role: string
          created_at: string
          id: string
          ip_address: unknown
          new_value: Json | null
          old_value: Json | null
          target_id: string | null
          target_table: string | null
          user_agent: string | null
        }
        Insert: {
          action: string
          actor_auth_id: string
          actor_role: string
          created_at?: string
          id?: string
          ip_address?: unknown
          new_value?: Json | null
          old_value?: Json | null
          target_id?: string | null
          target_table?: string | null
          user_agent?: string | null
        }
        Update: {
          action?: string
          actor_auth_id?: string
          actor_role?: string
          created_at?: string
          id?: string
          ip_address?: unknown
          new_value?: Json | null
          old_value?: Json | null
          target_id?: string | null
          target_table?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      ambulance_crew: {
        Row: {
          created_at: string | null
          crew_role: string
          crew_tier: string
          id: string
          is_active: boolean
          provider_id: string
          user_id: string
        }
        Insert: {
          created_at?: string | null
          crew_role: string
          crew_tier?: string
          id?: string
          is_active?: boolean
          provider_id: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          crew_role?: string
          crew_tier?: string
          id?: string
          is_active?: boolean
          provider_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ambulance_crew_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ambulance_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ambulance_crew_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ambulance_providers_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ambulance_crew_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      ambulance_current_location: {
        Row: {
          accuracy_m: number | null
          ambulance_id: string
          heading: number | null
          location: unknown
          received_at: string
          recorded_at: string
          speed_kmh: number | null
        }
        Insert: {
          accuracy_m?: number | null
          ambulance_id: string
          heading?: number | null
          location: unknown
          received_at?: string
          recorded_at: string
          speed_kmh?: number | null
        }
        Update: {
          accuracy_m?: number | null
          ambulance_id?: string
          heading?: number | null
          location?: unknown
          received_at?: string
          recorded_at?: string
          speed_kmh?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ambulance_current_location_ambulance_id_fkey"
            columns: ["ambulance_id"]
            isOneToOne: true
            referencedRelation: "ambulances"
            referencedColumns: ["id"]
          },
        ]
      }
      ambulance_locations: {
        Row: {
          accuracy_m: number | null
          ambulance_id: string
          heading: number | null
          id: number
          location: unknown
          received_at: string
          recorded_at: string
          request_id: string | null
          speed_kmh: number | null
        }
        Insert: {
          accuracy_m?: number | null
          ambulance_id: string
          heading?: number | null
          id?: number
          location: unknown
          received_at?: string
          recorded_at: string
          request_id?: string | null
          speed_kmh?: number | null
        }
        Update: {
          accuracy_m?: number | null
          ambulance_id?: string
          heading?: number | null
          id?: number
          location?: unknown
          received_at?: string
          recorded_at?: string
          request_id?: string | null
          speed_kmh?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ambulance_locations_ambulance_id_fkey"
            columns: ["ambulance_id"]
            isOneToOne: false
            referencedRelation: "ambulances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ambulance_locations_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "transport_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      ambulance_provider_admins: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          provider_id: string
          role: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          provider_id: string
          role?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          provider_id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ambulance_provider_admins_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ambulance_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ambulance_provider_admins_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ambulance_providers_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ambulance_provider_admins_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      ambulance_providers: {
        Row: {
          commission_rate: number
          contact_email: string | null
          contact_phone: string
          created_at: string | null
          hospital_id: string | null
          id: string
          is_active: boolean
          is_verified: boolean
          name: string
          ownership_category: string | null
          private_fleet: boolean
          provider_type: string
          reliability_score: number
          service_area: unknown
          service_hours_247: boolean
          service_radius_m: number | null
          updated_at: string | null
        }
        Insert: {
          commission_rate?: number
          contact_email?: string | null
          contact_phone: string
          created_at?: string | null
          hospital_id?: string | null
          id?: string
          is_active?: boolean
          is_verified?: boolean
          name: string
          ownership_category?: string | null
          private_fleet?: boolean
          provider_type: string
          reliability_score?: number
          service_area?: unknown
          service_hours_247?: boolean
          service_radius_m?: number | null
          updated_at?: string | null
        }
        Update: {
          commission_rate?: number
          contact_email?: string | null
          contact_phone?: string
          created_at?: string | null
          hospital_id?: string | null
          id?: string
          is_active?: boolean
          is_verified?: boolean
          name?: string
          ownership_category?: string | null
          private_fleet?: boolean
          provider_type?: string
          reliability_score?: number
          service_area?: unknown
          service_hours_247?: boolean
          service_radius_m?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ambulance_providers_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      ambulance_shift_crew: {
        Row: {
          crew_member_id: string | null
          hospital_admin_id: string | null
          id: string
          provider_admin_id: string | null
          shift_id: string
        }
        Insert: {
          crew_member_id?: string | null
          hospital_admin_id?: string | null
          id?: string
          provider_admin_id?: string | null
          shift_id: string
        }
        Update: {
          crew_member_id?: string | null
          hospital_admin_id?: string | null
          id?: string
          provider_admin_id?: string | null
          shift_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ambulance_shift_crew_crew_member_id_fkey"
            columns: ["crew_member_id"]
            isOneToOne: false
            referencedRelation: "ambulance_crew"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ambulance_shift_crew_hospital_admin_id_fkey"
            columns: ["hospital_admin_id"]
            isOneToOne: false
            referencedRelation: "hospital_admins"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ambulance_shift_crew_provider_admin_id_fkey"
            columns: ["provider_admin_id"]
            isOneToOne: false
            referencedRelation: "ambulance_provider_admins"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ambulance_shift_crew_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "ambulance_shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      ambulance_shifts: {
        Row: {
          ambulance_id: string
          created_at: string | null
          crew_tier: string
          ends_at: string
          id: string
          starts_at: string
        }
        Insert: {
          ambulance_id: string
          created_at?: string | null
          crew_tier: string
          ends_at: string
          id?: string
          starts_at: string
        }
        Update: {
          ambulance_id?: string
          created_at?: string | null
          crew_tier?: string
          ends_at?: string
          id?: string
          starts_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ambulance_shifts_ambulance_id_fkey"
            columns: ["ambulance_id"]
            isOneToOne: false
            referencedRelation: "ambulances"
            referencedColumns: ["id"]
          },
        ]
      }
      ambulances: {
        Row: {
          call_sign: string | null
          capabilities: string[]
          created_at: string | null
          home_base: unknown
          id: string
          is_active: boolean
          photo_url: string | null
          plate_number: string
          provider_id: string
          status: string
          updated_at: string | null
          vehicle_tier: string
        }
        Insert: {
          call_sign?: string | null
          capabilities?: string[]
          created_at?: string | null
          home_base: unknown
          id?: string
          is_active?: boolean
          photo_url?: string | null
          plate_number: string
          provider_id: string
          status?: string
          updated_at?: string | null
          vehicle_tier: string
        }
        Update: {
          call_sign?: string | null
          capabilities?: string[]
          created_at?: string | null
          home_base?: unknown
          id?: string
          is_active?: boolean
          photo_url?: string | null
          plate_number?: string
          provider_id?: string
          status?: string
          updated_at?: string | null
          vehicle_tier?: string
        }
        Relationships: [
          {
            foreignKeyName: "ambulances_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ambulance_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ambulances_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ambulance_providers_public"
            referencedColumns: ["id"]
          },
        ]
      }
      app_config: {
        Row: {
          key: string
          updated_at: string
          value: string
        }
        Insert: {
          key: string
          updated_at?: string
          value: string
        }
        Update: {
          key?: string
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      appointment_documents: {
        Row: {
          appointment_id: string
          created_at: string | null
          doc_type: string | null
          file_name: string | null
          file_size: number | null
          id: string
          mime_type: string | null
          uploaded_by: string
          url: string
        }
        Insert: {
          appointment_id: string
          created_at?: string | null
          doc_type?: string | null
          file_name?: string | null
          file_size?: number | null
          id?: string
          mime_type?: string | null
          uploaded_by: string
          url: string
        }
        Update: {
          appointment_id?: string
          created_at?: string | null
          doc_type?: string | null
          file_name?: string | null
          file_size?: number | null
          id?: string
          mime_type?: string | null
          uploaded_by?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_documents_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_documents_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments_with_vitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      appointments: {
        Row: {
          appointment_date: string
          approval_note: string | null
          attendance_intent: string | null
          attendance_intent_at: string | null
          approval_status: string | null
          assigned_doctor_id: string | null
          booked_by_staff_id: string | null
          booking_mode: string | null
          booking_ref: string
          cancellation_reason: string | null
          cancelled_at: string | null
          check_in_date: string | null
          checked_in_at: string | null
          clinic_id: string | null
          consult_duration_secs: number | null
          consult_ended_at: string | null
          consult_started_at: string | null
          consultation_fee: number | null
          created_at: string | null
          dependent_id: string | null
          diagnosis: string | null
          doctor_id: string | null
          doctor_notes: string | null
          doctor_user_id: string | null
          emr_record_id: string | null
          emr_synced: boolean | null
          end_time: string | null
          estimated_wait: number | null
          evidence_url: string | null
          follow_up_of_appointment_id: string | null
          home_visit_address: string | null
          hospital_id: string | null
          id: string
          investigations: string | null
          left_queue_at: string | null
          left_queue_reason: string | null
          next_up_alert_sent_at: string | null
          no_show_at: string | null
          patient_id: string | null
          payment_method: string | null
          prescription: string | null
          prescription_url: string | null
          queue_position: number | null
          queue_rank_override: number | null
          reason: string | null
          referral_reason: string | null
          referred_by_doctor_id: string | null
          referring_clinic_id: string | null
          referring_hospital_id: string | null
          refund_pct: number | null
          reminder_sent_1h: boolean | null
          reminder_sent_24h: boolean | null
          requeue_count: number
          requeued_at: string | null
          reschedule_count: number
          reschedule_deadline: string | null
          reschedule_reason: string | null
          rescheduled_from: string | null
          service_id: string | null
          slot_id: string | null
          start_time: string
          status: string
          symptom_description: string | null
          treatment_plan: string | null
          type: string
          updated_at: string | null
          urgency: string | null
          waiting_time_secs: number | null
          walkin_patient_name: string | null
          walkin_patient_phone: string | null
        }
        Insert: {
          appointment_date: string
          approval_note?: string | null
          attendance_intent?: string | null
          attendance_intent_at?: string | null
          approval_status?: string | null
          assigned_doctor_id?: string | null
          booked_by_staff_id?: string | null
          booking_mode?: string | null
          booking_ref?: string
          cancellation_reason?: string | null
          cancelled_at?: string | null
          check_in_date?: string | null
          checked_in_at?: string | null
          clinic_id?: string | null
          consult_duration_secs?: number | null
          consult_ended_at?: string | null
          consult_started_at?: string | null
          consultation_fee?: number | null
          created_at?: string | null
          dependent_id?: string | null
          diagnosis?: string | null
          doctor_id?: string | null
          doctor_notes?: string | null
          doctor_user_id?: string | null
          emr_record_id?: string | null
          emr_synced?: boolean | null
          end_time?: string | null
          estimated_wait?: number | null
          evidence_url?: string | null
          follow_up_of_appointment_id?: string | null
          home_visit_address?: string | null
          hospital_id?: string | null
          id?: string
          investigations?: string | null
          left_queue_at?: string | null
          left_queue_reason?: string | null
          next_up_alert_sent_at?: string | null
          no_show_at?: string | null
          patient_id?: string | null
          payment_method?: string | null
          prescription?: string | null
          prescription_url?: string | null
          queue_position?: number | null
          queue_rank_override?: number | null
          reason?: string | null
          referral_reason?: string | null
          referred_by_doctor_id?: string | null
          referring_clinic_id?: string | null
          referring_hospital_id?: string | null
          refund_pct?: number | null
          reminder_sent_1h?: boolean | null
          reminder_sent_24h?: boolean | null
          requeue_count?: number
          requeued_at?: string | null
          reschedule_count?: number
          reschedule_deadline?: string | null
          reschedule_reason?: string | null
          rescheduled_from?: string | null
          service_id?: string | null
          slot_id?: string | null
          start_time: string
          status?: string
          symptom_description?: string | null
          treatment_plan?: string | null
          type: string
          updated_at?: string | null
          urgency?: string | null
          waiting_time_secs?: number | null
          walkin_patient_name?: string | null
          walkin_patient_phone?: string | null
        }
        Update: {
          appointment_date?: string
          approval_note?: string | null
          attendance_intent?: string | null
          attendance_intent_at?: string | null
          approval_status?: string | null
          assigned_doctor_id?: string | null
          booked_by_staff_id?: string | null
          booking_mode?: string | null
          booking_ref?: string
          cancellation_reason?: string | null
          cancelled_at?: string | null
          check_in_date?: string | null
          checked_in_at?: string | null
          clinic_id?: string | null
          consult_duration_secs?: number | null
          consult_ended_at?: string | null
          consult_started_at?: string | null
          consultation_fee?: number | null
          created_at?: string | null
          dependent_id?: string | null
          diagnosis?: string | null
          doctor_id?: string | null
          doctor_notes?: string | null
          doctor_user_id?: string | null
          emr_record_id?: string | null
          emr_synced?: boolean | null
          end_time?: string | null
          estimated_wait?: number | null
          evidence_url?: string | null
          follow_up_of_appointment_id?: string | null
          home_visit_address?: string | null
          hospital_id?: string | null
          id?: string
          investigations?: string | null
          left_queue_at?: string | null
          left_queue_reason?: string | null
          next_up_alert_sent_at?: string | null
          no_show_at?: string | null
          patient_id?: string | null
          payment_method?: string | null
          prescription?: string | null
          prescription_url?: string | null
          queue_position?: number | null
          queue_rank_override?: number | null
          reason?: string | null
          referral_reason?: string | null
          referred_by_doctor_id?: string | null
          referring_clinic_id?: string | null
          referring_hospital_id?: string | null
          refund_pct?: number | null
          reminder_sent_1h?: boolean | null
          reminder_sent_24h?: boolean | null
          requeue_count?: number
          requeued_at?: string | null
          reschedule_count?: number
          reschedule_deadline?: string | null
          reschedule_reason?: string | null
          rescheduled_from?: string | null
          service_id?: string | null
          slot_id?: string | null
          start_time?: string
          status?: string
          symptom_description?: string | null
          treatment_plan?: string | null
          type?: string
          updated_at?: string | null
          urgency?: string | null
          waiting_time_secs?: number | null
          walkin_patient_name?: string | null
          walkin_patient_phone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "appointments_assigned_doctor_id_fkey"
            columns: ["assigned_doctor_id"]
            isOneToOne: false
            referencedRelation: "doctors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_booked_by_staff_id_fkey"
            columns: ["booked_by_staff_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_clinic_id_fkey"
            columns: ["clinic_id"]
            isOneToOne: false
            referencedRelation: "hospital_clinics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_dependent_id_fkey"
            columns: ["dependent_id"]
            isOneToOne: false
            referencedRelation: "dependents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_doctor_id_fkey"
            columns: ["doctor_id"]
            isOneToOne: false
            referencedRelation: "doctors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_doctor_user_id_fkey"
            columns: ["doctor_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_follow_up_of_appointment_id_fkey"
            columns: ["follow_up_of_appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_follow_up_of_appointment_id_fkey"
            columns: ["follow_up_of_appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments_with_vitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_referred_by_doctor_id_fkey"
            columns: ["referred_by_doctor_id"]
            isOneToOne: false
            referencedRelation: "doctors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_referring_clinic_id_fkey"
            columns: ["referring_clinic_id"]
            isOneToOne: false
            referencedRelation: "hospital_clinics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_referring_hospital_id_fkey"
            columns: ["referring_hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_rescheduled_from_fkey"
            columns: ["rescheduled_from"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_rescheduled_from_fkey"
            columns: ["rescheduled_from"]
            isOneToOne: false
            referencedRelation: "appointments_with_vitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_slot_id_fkey"
            columns: ["slot_id"]
            isOneToOne: false
            referencedRelation: "time_slots"
            referencedColumns: ["id"]
          },
        ]
      }
      availability_templates: {
        Row: {
          created_at: string | null
          day_of_week: number
          doctor_id: string
          end_time: string
          id: string
          is_active: boolean | null
          is_virtual: boolean | null
          max_concurrent: number | null
          slot_duration: number | null
          start_time: string
        }
        Insert: {
          created_at?: string | null
          day_of_week: number
          doctor_id: string
          end_time: string
          id?: string
          is_active?: boolean | null
          is_virtual?: boolean | null
          max_concurrent?: number | null
          slot_duration?: number | null
          start_time: string
        }
        Update: {
          created_at?: string | null
          day_of_week?: number
          doctor_id?: string
          end_time?: string
          id?: string
          is_active?: boolean | null
          is_virtual?: boolean | null
          max_concurrent?: number | null
          slot_duration?: number | null
          start_time?: string
        }
        Relationships: [
          {
            foreignKeyName: "availability_templates_doctor_id_fkey"
            columns: ["doctor_id"]
            isOneToOne: false
            referencedRelation: "doctors"
            referencedColumns: ["id"]
          },
        ]
      }
      care_plan_task_logs: {
        Row: {
          done_at: string
          done_on: string
          id: string
          logged_by: string | null
          plan_id: string
          reading_id: string | null
          slot: number
          task_id: string
        }
        Insert: {
          done_at?: string
          done_on?: string
          id?: string
          logged_by?: string | null
          plan_id: string
          reading_id?: string | null
          slot?: number
          task_id: string
        }
        Update: {
          done_at?: string
          done_on?: string
          id?: string
          logged_by?: string | null
          plan_id?: string
          reading_id?: string | null
          slot?: number
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "care_plan_task_logs_logged_by_fkey"
            columns: ["logged_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "care_plan_task_logs_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "care_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "care_plan_task_logs_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "care_plan_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      care_plan_task_times: {
        Row: {
          created_at: string
          day_of_month: number | null
          day_of_week: number | null
          enabled: boolean
          id: string
          slot: number
          task_id: string
          time_of_day: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          day_of_month?: number | null
          day_of_week?: number | null
          enabled?: boolean
          id?: string
          slot: number
          task_id: string
          time_of_day: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          day_of_month?: number | null
          day_of_week?: number | null
          enabled?: boolean
          id?: string
          slot?: number
          task_id?: string
          time_of_day?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "care_plan_task_times_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "care_plan_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      care_plan_tasks: {
        Row: {
          cadence: string
          created_at: string
          due_on: string | null
          ends_on: string | null
          id: string
          measure: string | null
          plan_id: string
          sort_order: number
          times_per_period: number
          title: string
        }
        Insert: {
          cadence?: string
          created_at?: string
          due_on?: string | null
          ends_on?: string | null
          id?: string
          measure?: string | null
          plan_id: string
          sort_order?: number
          times_per_period?: number
          title: string
        }
        Update: {
          cadence?: string
          created_at?: string
          due_on?: string | null
          ends_on?: string | null
          id?: string
          measure?: string | null
          plan_id?: string
          sort_order?: number
          times_per_period?: number
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "care_plan_tasks_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "care_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      care_plans: {
        Row: {
          condition: string | null
          created_at: string
          created_by: string | null
          doctor_id: string | null
          ends_on: string | null
          hospital_id: string | null
          id: string
          next_check_in: string | null
          notes: string | null
          patient_id: string
          source: string
          starts_on: string
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          condition?: string | null
          created_at?: string
          created_by?: string | null
          doctor_id?: string | null
          ends_on?: string | null
          hospital_id?: string | null
          id?: string
          next_check_in?: string | null
          notes?: string | null
          patient_id: string
          source?: string
          starts_on?: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          condition?: string | null
          created_at?: string
          created_by?: string | null
          doctor_id?: string | null
          ends_on?: string | null
          hospital_id?: string | null
          id?: string
          next_check_in?: string | null
          notes?: string | null
          patient_id?: string
          source?: string
          starts_on?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "care_plans_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "care_plans_doctor_id_fkey"
            columns: ["doctor_id"]
            isOneToOne: false
            referencedRelation: "doctors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "care_plans_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "care_plans_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      clinic_admins: {
        Row: {
          clinic_id: string
          created_at: string | null
          hospital_id: string
          id: string
          is_active: boolean | null
          role: string | null
          user_id: string
        }
        Insert: {
          clinic_id: string
          created_at?: string | null
          hospital_id: string
          id?: string
          is_active?: boolean | null
          role?: string | null
          user_id: string
        }
        Update: {
          clinic_id?: string
          created_at?: string | null
          hospital_id?: string
          id?: string
          is_active?: boolean | null
          role?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "clinic_admins_clinic_id_fkey"
            columns: ["clinic_id"]
            isOneToOne: false
            referencedRelation: "hospital_clinics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinic_admins_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinic_admins_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      clinics: {
        Row: {
          created_at: string | null
          description: string | null
          display_order: number | null
          hospital_id: string
          id: string
          is_active: boolean
          is_opd: boolean
          name: string
          requires_referral: boolean
          specialty_id: string | null
        }
        Insert: {
          created_at?: string | null
          description?: string | null
          display_order?: number | null
          hospital_id: string
          id?: string
          is_active?: boolean
          is_opd?: boolean
          name: string
          requires_referral?: boolean
          specialty_id?: string | null
        }
        Update: {
          created_at?: string | null
          description?: string | null
          display_order?: number | null
          hospital_id?: string
          id?: string
          is_active?: boolean
          is_opd?: boolean
          name?: string
          requires_referral?: boolean
          specialty_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clinics_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinics_specialty_id_fkey"
            columns: ["specialty_id"]
            isOneToOne: false
            referencedRelation: "specialties"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_members: {
        Row: {
          auth_id: string | null
          avatar_url: string | null
          conversation_id: string
          display_name: string
          hospital_id: string | null
          id: string
          last_read_at: string | null
          role: string
        }
        Insert: {
          auth_id?: string | null
          avatar_url?: string | null
          conversation_id: string
          display_name: string
          hospital_id?: string | null
          id?: string
          last_read_at?: string | null
          role: string
        }
        Update: {
          auth_id?: string | null
          avatar_url?: string | null
          conversation_id?: string
          display_name?: string
          hospital_id?: string | null
          id?: string
          last_read_at?: string | null
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_members_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_members_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          appointment_id: string | null
          created_at: string
          created_by: string | null
          id: string
          kind: string
          last_message_at: string | null
          status: string
        }
        Insert: {
          appointment_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          last_message_at?: string | null
          status?: string
        }
        Update: {
          appointment_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          last_message_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversations_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments_with_vitals"
            referencedColumns: ["id"]
          },
        ]
      }
      counter_reconciliation_log: {
        Row: {
          column_name: string
          entity_id: string
          entity_type: string
          id: string
          new_value: string | null
          old_value: string | null
          ran_at: string
        }
        Insert: {
          column_name: string
          entity_id: string
          entity_type: string
          id?: string
          new_value?: string | null
          old_value?: string | null
          ran_at?: string
        }
        Update: {
          column_name?: string
          entity_id?: string
          entity_type?: string
          id?: string
          new_value?: string | null
          old_value?: string | null
          ran_at?: string
        }
        Relationships: []
      }
      dependent_links: {
        Row: {
          caretaker_id: string
          created_at: string
          dependent_id: string
          id: string
          linked_at: string
          relationship: string
          status: string
          unlinked_at: string | null
          unlinked_by: string | null
        }
        Insert: {
          caretaker_id: string
          created_at?: string
          dependent_id: string
          id?: string
          linked_at?: string
          relationship: string
          status?: string
          unlinked_at?: string | null
          unlinked_by?: string | null
        }
        Update: {
          caretaker_id?: string
          created_at?: string
          dependent_id?: string
          id?: string
          linked_at?: string
          relationship?: string
          status?: string
          unlinked_at?: string | null
          unlinked_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dependent_links_caretaker_id_fkey"
            columns: ["caretaker_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dependent_links_dependent_id_fkey"
            columns: ["dependent_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dependent_links_unlinked_by_fkey"
            columns: ["unlinked_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      dependents: {
        Row: {
          created_at: string | null
          date_of_birth: string | null
          full_name: string
          gender: string | null
          id: string
          relationship: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          date_of_birth?: string | null
          full_name: string
          gender?: string | null
          id?: string
          relationship?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          date_of_birth?: string | null
          full_name?: string
          gender?: string | null
          id?: string
          relationship?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dependents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      dispatch_attempts: {
        Row: {
          active_units_total: number | null
          candidates_after_filter: number
          candidates_found: number
          created_at: string
          id: string
          nearest_unit_m: number | null
          offers_made: number
          on_duty_units_total: number | null
          radius_m: number
          reject_reasons: Json
          request_id: string
          round: number
        }
        Insert: {
          active_units_total?: number | null
          candidates_after_filter?: number
          candidates_found?: number
          created_at?: string
          id?: string
          nearest_unit_m?: number | null
          offers_made?: number
          on_duty_units_total?: number | null
          radius_m: number
          reject_reasons?: Json
          request_id: string
          round: number
        }
        Update: {
          active_units_total?: number | null
          candidates_after_filter?: number
          candidates_found?: number
          created_at?: string
          id?: string
          nearest_unit_m?: number | null
          offers_made?: number
          on_duty_units_total?: number | null
          radius_m?: number
          reject_reasons?: Json
          request_id?: string
          round?: number
        }
        Relationships: [
          {
            foreignKeyName: "dispatch_attempts_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "transport_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      dispatch_offers: {
        Row: {
          ambulance_id: string
          decline_reason: string | null
          eta_seconds: number | null
          expires_at: string
          id: string
          offered_at: string
          rank: number
          request_id: string
          responded_at: string | null
          response: string
          round: number
          score: number
        }
        Insert: {
          ambulance_id: string
          decline_reason?: string | null
          eta_seconds?: number | null
          expires_at: string
          id?: string
          offered_at?: string
          rank: number
          request_id: string
          responded_at?: string | null
          response?: string
          round?: number
          score: number
        }
        Update: {
          ambulance_id?: string
          decline_reason?: string | null
          eta_seconds?: number | null
          expires_at?: string
          id?: string
          offered_at?: string
          rank?: number
          request_id?: string
          responded_at?: string | null
          response?: string
          round?: number
          score?: number
        }
        Relationships: [
          {
            foreignKeyName: "dispatch_offers_ambulance_id_fkey"
            columns: ["ambulance_id"]
            isOneToOne: false
            referencedRelation: "ambulances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_offers_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "transport_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      dispatcher_alerts: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          created_at: string | null
          id: string
          kind: string
          message: string
          request_id: string | null
          severity: string
        }
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          created_at?: string | null
          id?: string
          kind: string
          message: string
          request_id?: string | null
          severity: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          created_at?: string | null
          id?: string
          kind?: string
          message?: string
          request_id?: string | null
          severity?: string
        }
        Relationships: [
          {
            foreignKeyName: "dispatcher_alerts_acknowledged_by_fkey"
            columns: ["acknowledged_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatcher_alerts_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "transport_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      doctor_clinics: {
        Row: {
          clinic_id: string
          created_at: string
          doctor_id: string
          id: string
        }
        Insert: {
          clinic_id: string
          created_at?: string
          doctor_id: string
          id?: string
        }
        Update: {
          clinic_id?: string
          created_at?: string
          doctor_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "doctor_clinics_clinic_id_fkey"
            columns: ["clinic_id"]
            isOneToOne: false
            referencedRelation: "hospital_clinics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "doctor_clinics_doctor_id_fkey"
            columns: ["doctor_id"]
            isOneToOne: false
            referencedRelation: "doctors"
            referencedColumns: ["id"]
          },
        ]
      }
      doctor_profiles: {
        Row: {
          accepts_direct_home_visit: boolean
          accepts_direct_virtual: boolean
          bio: string | null
          created_at: string
          home_visit_fee: number | null
          is_paused: boolean
          level: string | null
          qualification: string | null
          show_phone_to_patients: boolean
          specialty_id: string | null
          title: string | null
          updated_at: string
          user_id: string
          virtual_fee: number | null
          years_experience: number | null
        }
        Insert: {
          accepts_direct_home_visit?: boolean
          accepts_direct_virtual?: boolean
          bio?: string | null
          created_at?: string
          home_visit_fee?: number | null
          is_paused?: boolean
          level?: string | null
          qualification?: string | null
          show_phone_to_patients?: boolean
          specialty_id?: string | null
          title?: string | null
          updated_at?: string
          user_id: string
          virtual_fee?: number | null
          years_experience?: number | null
        }
        Update: {
          accepts_direct_home_visit?: boolean
          accepts_direct_virtual?: boolean
          bio?: string | null
          created_at?: string
          home_visit_fee?: number | null
          is_paused?: boolean
          level?: string | null
          qualification?: string | null
          show_phone_to_patients?: boolean
          specialty_id?: string | null
          title?: string | null
          updated_at?: string
          user_id?: string
          virtual_fee?: number | null
          years_experience?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "doctor_profiles_specialty_id_fkey"
            columns: ["specialty_id"]
            isOneToOne: false
            referencedRelation: "specialties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "doctor_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      doctor_qualification_documents: {
        Row: {
          file_path: string
          id: string
          title: string
          uploaded_at: string
          user_id: string
        }
        Insert: {
          file_path: string
          id?: string
          title: string
          uploaded_at?: string
          user_id: string
        }
        Update: {
          file_path?: string
          id?: string
          title?: string
          uploaded_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "doctor_qualification_documents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      doctor_specialties: {
        Row: {
          doctor_id: string
          specialty_id: string
        }
        Insert: {
          doctor_id: string
          specialty_id: string
        }
        Update: {
          doctor_id?: string
          specialty_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "doctor_specialties_doctor_id_fkey"
            columns: ["doctor_id"]
            isOneToOne: false
            referencedRelation: "doctors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "doctor_specialties_specialty_id_fkey"
            columns: ["specialty_id"]
            isOneToOne: false
            referencedRelation: "specialties"
            referencedColumns: ["id"]
          },
        ]
      }
      doctors: {
        Row: {
          accepts_virtual: boolean | null
          auth_user_id: string | null
          availability_status: string | null
          avatar_url: string | null
          avg_rating: number | null
          bio: string | null
          clinic_id: string | null
          consultation_fee: number | null
          created_at: string | null
          doctor_id: string | null
          email: string | null
          full_name: string
          hospital_id: string
          id: string
          is_active: boolean | null
          level: string | null
          mdcn_number: string | null
          qualification: string | null
          review_count: number | null
          specialty_id: string | null
          title: string | null
          updated_at: string | null
          user_id: string | null
          virtual_fee: number | null
          years_experience: number | null
        }
        Insert: {
          accepts_virtual?: boolean | null
          auth_user_id?: string | null
          availability_status?: string | null
          avatar_url?: string | null
          avg_rating?: number | null
          bio?: string | null
          clinic_id?: string | null
          consultation_fee?: number | null
          created_at?: string | null
          doctor_id?: string | null
          email?: string | null
          full_name: string
          hospital_id: string
          id?: string
          is_active?: boolean | null
          level?: string | null
          mdcn_number?: string | null
          qualification?: string | null
          review_count?: number | null
          specialty_id?: string | null
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          virtual_fee?: number | null
          years_experience?: number | null
        }
        Update: {
          accepts_virtual?: boolean | null
          auth_user_id?: string | null
          availability_status?: string | null
          avatar_url?: string | null
          avg_rating?: number | null
          bio?: string | null
          clinic_id?: string | null
          consultation_fee?: number | null
          created_at?: string | null
          doctor_id?: string | null
          email?: string | null
          full_name?: string
          hospital_id?: string
          id?: string
          is_active?: boolean | null
          level?: string | null
          mdcn_number?: string | null
          qualification?: string | null
          review_count?: number | null
          specialty_id?: string | null
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          virtual_fee?: number | null
          years_experience?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "doctors_clinic_id_fkey"
            columns: ["clinic_id"]
            isOneToOne: false
            referencedRelation: "hospital_clinics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "doctors_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "doctors_specialty_id_fkey"
            columns: ["specialty_id"]
            isOneToOne: false
            referencedRelation: "specialties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "doctors_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      emergency_directory: {
        Row: {
          alt_phone: string | null
          city: string | null
          country: string
          created_at: string
          id: string
          is_active: boolean
          kind: string
          last_verified_at: string
          latitude: number | null
          longitude: number | null
          name: string
          notes: string | null
          phone: string
          priority: number
          state: string | null
          updated_at: string
          verification_note: string | null
          verified_by: string
        }
        Insert: {
          alt_phone?: string | null
          city?: string | null
          country?: string
          created_at?: string
          id?: string
          is_active?: boolean
          kind: string
          last_verified_at: string
          latitude?: number | null
          longitude?: number | null
          name: string
          notes?: string | null
          phone: string
          priority?: number
          state?: string | null
          updated_at?: string
          verification_note?: string | null
          verified_by: string
        }
        Update: {
          alt_phone?: string | null
          city?: string | null
          country?: string
          created_at?: string
          id?: string
          is_active?: boolean
          kind?: string
          last_verified_at?: string
          latitude?: number | null
          longitude?: number | null
          name?: string
          notes?: string | null
          phone?: string
          priority?: number
          state?: string | null
          updated_at?: string
          verification_note?: string | null
          verified_by?: string
        }
        Relationships: []
      }
      emr_integrations: {
        Row: {
          auth_type: string | null
          created_at: string | null
          credentials: Json | null
          error_message: string | null
          fhir_base_url: string | null
          hospital_id: string
          id: string
          is_active: boolean | null
          last_sync_at: string | null
          sync_status: string | null
          system_name: string
          updated_at: string | null
        }
        Insert: {
          auth_type?: string | null
          created_at?: string | null
          credentials?: Json | null
          error_message?: string | null
          fhir_base_url?: string | null
          hospital_id: string
          id?: string
          is_active?: boolean | null
          last_sync_at?: string | null
          sync_status?: string | null
          system_name: string
          updated_at?: string | null
        }
        Update: {
          auth_type?: string | null
          created_at?: string | null
          credentials?: Json | null
          error_message?: string | null
          fhir_base_url?: string | null
          hospital_id?: string
          id?: string
          is_active?: boolean | null
          last_sync_at?: string | null
          sync_status?: string | null
          system_name?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "emr_integrations_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: true
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      hospital_admins: {
        Row: {
          admin_id: string | null
          created_at: string | null
          credentials: Json | null
          crew_role: string | null
          crew_tier: string | null
          hospital_id: string
          id: string
          is_active: boolean
          role: string | null
          user_id: string
        }
        Insert: {
          admin_id?: string | null
          created_at?: string | null
          credentials?: Json | null
          crew_role?: string | null
          crew_tier?: string | null
          hospital_id: string
          id?: string
          is_active?: boolean
          role?: string | null
          user_id: string
        }
        Update: {
          admin_id?: string | null
          created_at?: string | null
          credentials?: Json | null
          crew_role?: string | null
          crew_tier?: string | null
          hospital_id?: string
          id?: string
          is_active?: boolean
          role?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hospital_admins_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hospital_admins_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      hospital_beds: {
        Row: {
          bed_type: string
          clinic_id: string | null
          created_at: string
          hospital_id: string
          id: string
          label: string
          occupied_by_appointment_id: string | null
          status: string
          status_changed_at: string
          status_note: string | null
          updated_at: string
          ward: string | null
        }
        Insert: {
          bed_type?: string
          clinic_id?: string | null
          created_at?: string
          hospital_id: string
          id?: string
          label: string
          occupied_by_appointment_id?: string | null
          status?: string
          status_changed_at?: string
          status_note?: string | null
          updated_at?: string
          ward?: string | null
        }
        Update: {
          bed_type?: string
          clinic_id?: string | null
          created_at?: string
          hospital_id?: string
          id?: string
          label?: string
          occupied_by_appointment_id?: string | null
          status?: string
          status_changed_at?: string
          status_note?: string | null
          updated_at?: string
          ward?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hospital_beds_clinic_id_fkey"
            columns: ["clinic_id"]
            isOneToOne: false
            referencedRelation: "hospital_clinics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hospital_beds_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hospital_beds_occupied_by_appointment_id_fkey"
            columns: ["occupied_by_appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hospital_beds_occupied_by_appointment_id_fkey"
            columns: ["occupied_by_appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments_with_vitals"
            referencedColumns: ["id"]
          },
        ]
      }
      hospital_clinic_hours: {
        Row: {
          clinic_id: string
          close_time: string
          created_at: string
          day_of_week: number
          id: string
          is_closed: boolean
          open_time: string
        }
        Insert: {
          clinic_id: string
          close_time?: string
          created_at?: string
          day_of_week: number
          id?: string
          is_closed?: boolean
          open_time?: string
        }
        Update: {
          clinic_id?: string
          close_time?: string
          created_at?: string
          day_of_week?: number
          id?: string
          is_closed?: boolean
          open_time?: string
        }
        Relationships: [
          {
            foreignKeyName: "hospital_clinic_hours_clinic_id_fkey"
            columns: ["clinic_id"]
            isOneToOne: false
            referencedRelation: "hospital_clinics"
            referencedColumns: ["id"]
          },
        ]
      }
      hospital_clinics: {
        Row: {
          created_at: string | null
          daily_booking_limit: number | null
          description: string | null
          gender_restriction: string | null
          hospital_id: string
          id: string
          is_active: boolean | null
          is_emergency: boolean
          is_opd: boolean
          max_age: number | null
          min_age: number | null
          name: string
          service_tags: string[]
          sort_order: number | null
        }
        Insert: {
          created_at?: string | null
          daily_booking_limit?: number | null
          description?: string | null
          gender_restriction?: string | null
          hospital_id: string
          id?: string
          is_active?: boolean | null
          is_emergency?: boolean
          is_opd?: boolean
          max_age?: number | null
          min_age?: number | null
          name: string
          service_tags?: string[]
          sort_order?: number | null
        }
        Update: {
          created_at?: string | null
          daily_booking_limit?: number | null
          description?: string | null
          gender_restriction?: string | null
          hospital_id?: string
          id?: string
          is_active?: boolean | null
          is_emergency?: boolean
          is_opd?: boolean
          max_age?: number | null
          min_age?: number | null
          name?: string
          service_tags?: string[]
          sort_order?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "hospital_clinics_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      hospital_images: {
        Row: {
          caption: string | null
          created_at: string | null
          hospital_id: string
          id: string
          sort_order: number | null
          url: string
        }
        Insert: {
          caption?: string | null
          created_at?: string | null
          hospital_id: string
          id?: string
          sort_order?: number | null
          url: string
        }
        Update: {
          caption?: string | null
          created_at?: string | null
          hospital_id?: string
          id?: string
          sort_order?: number | null
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "hospital_images_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      hospital_operating_hours: {
        Row: {
          close_time: string
          day_of_week: number
          hospital_id: string
          id: string
          is_closed: boolean | null
          open_time: string
        }
        Insert: {
          close_time: string
          day_of_week: number
          hospital_id: string
          id?: string
          is_closed?: boolean | null
          open_time: string
        }
        Update: {
          close_time?: string
          day_of_week?: number
          hospital_id?: string
          id?: string
          is_closed?: boolean | null
          open_time?: string
        }
        Relationships: [
          {
            foreignKeyName: "hospital_operating_hours_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      hospital_specialties: {
        Row: {
          hospital_id: string
          specialty_id: string
        }
        Insert: {
          hospital_id: string
          specialty_id: string
        }
        Update: {
          hospital_id?: string
          specialty_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hospital_specialties_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hospital_specialties_specialty_id_fkey"
            columns: ["specialty_id"]
            isOneToOne: false
            referencedRelation: "specialties"
            referencedColumns: ["id"]
          },
        ]
      }
      hospital_subscriptions: {
        Row: {
          billing_cycle: string | null
          created_at: string | null
          current_period_end: string | null
          current_period_start: string | null
          grace_period_ends_at: string | null
          hospital_id: string
          id: string
          paystack_customer_id: string | null
          paystack_sub_code: string | null
          plan_id: string
          status: string
          trial_ends_at: string | null
          updated_at: string | null
        }
        Insert: {
          billing_cycle?: string | null
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          grace_period_ends_at?: string | null
          hospital_id: string
          id?: string
          paystack_customer_id?: string | null
          paystack_sub_code?: string | null
          plan_id: string
          status?: string
          trial_ends_at?: string | null
          updated_at?: string | null
        }
        Update: {
          billing_cycle?: string | null
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          grace_period_ends_at?: string | null
          hospital_id?: string
          id?: string
          paystack_customer_id?: string | null
          paystack_sub_code?: string | null
          plan_id?: string
          status?: string
          trial_ends_at?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hospital_subscriptions_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: true
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hospital_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      hospitals: {
        Row: {
          accepts_virtual: boolean | null
          address: string
          allow_self_check_in: boolean
          ambulance_private_fleet: boolean
          ambulance_service_hours_247: boolean
          ambulance_service_radius_m: number | null
          approval_mode: string | null
          avg_rating: number | null
          bed_space_reminder_minutes: number
          bed_space_status: string
          bed_space_updated_at: string | null
          beds_free: number | null
          beds_total: number | null
          city: string
          clinic_model: string | null
          country: string | null
          cover_url: string | null
          created_at: string | null
          daily_booking_limit: number | null
          description: string | null
          email: string | null
          email_reminders: boolean
          emergency_hours: boolean | null
          emr_system: string | null
          hospital_id: string | null
          id: string
          is_24_hours: boolean
          is_active: boolean | null
          is_verified: boolean | null
          latitude: number | null
          logo_url: string | null
          longitude: number | null
          mdcn_accreditation: string | null
          name: string
          opd_fee: number | null
          owner_email: string | null
          owner_name: string | null
          owner_phone: string | null
          ownership: string | null
          paystack_account_last4: string | null
          paystack_bank_name: string | null
          paystack_subaccount_code: string | null
          phone: string | null
          registration_number: string | null
          requires_referral: boolean | null
          review_count: number | null
          slug: string
          sms_reminders: boolean
          state: string
          total_bookings: number | null
          type: string
          updated_at: string | null
          whatsapp: string | null
        }
        Insert: {
          accepts_virtual?: boolean | null
          address: string
          allow_self_check_in?: boolean
          ambulance_private_fleet?: boolean
          ambulance_service_hours_247?: boolean
          ambulance_service_radius_m?: number | null
          approval_mode?: string | null
          avg_rating?: number | null
          bed_space_reminder_minutes?: number
          bed_space_status?: string
          bed_space_updated_at?: string | null
          beds_free?: number | null
          beds_total?: number | null
          city: string
          clinic_model?: string | null
          country?: string | null
          cover_url?: string | null
          created_at?: string | null
          daily_booking_limit?: number | null
          description?: string | null
          email?: string | null
          email_reminders?: boolean
          emergency_hours?: boolean | null
          emr_system?: string | null
          hospital_id?: string | null
          id?: string
          is_24_hours?: boolean
          is_active?: boolean | null
          is_verified?: boolean | null
          latitude?: number | null
          logo_url?: string | null
          longitude?: number | null
          mdcn_accreditation?: string | null
          name: string
          opd_fee?: number | null
          owner_email?: string | null
          owner_name?: string | null
          owner_phone?: string | null
          ownership?: string | null
          paystack_account_last4?: string | null
          paystack_bank_name?: string | null
          paystack_subaccount_code?: string | null
          phone?: string | null
          registration_number?: string | null
          requires_referral?: boolean | null
          review_count?: number | null
          slug: string
          sms_reminders?: boolean
          state: string
          total_bookings?: number | null
          type?: string
          updated_at?: string | null
          whatsapp?: string | null
        }
        Update: {
          accepts_virtual?: boolean | null
          address?: string
          allow_self_check_in?: boolean
          ambulance_private_fleet?: boolean
          ambulance_service_hours_247?: boolean
          ambulance_service_radius_m?: number | null
          approval_mode?: string | null
          avg_rating?: number | null
          bed_space_reminder_minutes?: number
          bed_space_status?: string
          bed_space_updated_at?: string | null
          beds_free?: number | null
          beds_total?: number | null
          city?: string
          clinic_model?: string | null
          country?: string | null
          cover_url?: string | null
          created_at?: string | null
          daily_booking_limit?: number | null
          description?: string | null
          email?: string | null
          email_reminders?: boolean
          emergency_hours?: boolean | null
          emr_system?: string | null
          hospital_id?: string | null
          id?: string
          is_24_hours?: boolean
          is_active?: boolean | null
          is_verified?: boolean | null
          latitude?: number | null
          logo_url?: string | null
          longitude?: number | null
          mdcn_accreditation?: string | null
          name?: string
          opd_fee?: number | null
          owner_email?: string | null
          owner_name?: string | null
          owner_phone?: string | null
          ownership?: string | null
          paystack_account_last4?: string | null
          paystack_bank_name?: string | null
          paystack_subaccount_code?: string | null
          phone?: string | null
          registration_number?: string | null
          requires_referral?: boolean | null
          review_count?: number | null
          slug?: string
          sms_reminders?: boolean
          state?: string
          total_bookings?: number | null
          type?: string
          updated_at?: string | null
          whatsapp?: string | null
        }
        Relationships: []
      }
      lab_results: {
        Row: {
          analyte: string
          created_at: string
          document_url: string | null
          flag: string
          hospital_id: string | null
          id: string
          note: string | null
          patient_id: string | null
          reference_range: string | null
          reported_at: string
          reported_by: string | null
          test_order_id: string
          unit: string | null
          value_numeric: number | null
          value_text: string | null
        }
        Insert: {
          analyte: string
          created_at?: string
          document_url?: string | null
          flag?: string
          hospital_id?: string | null
          id?: string
          note?: string | null
          patient_id?: string | null
          reference_range?: string | null
          reported_at?: string
          reported_by?: string | null
          test_order_id: string
          unit?: string | null
          value_numeric?: number | null
          value_text?: string | null
        }
        Update: {
          analyte?: string
          created_at?: string
          document_url?: string | null
          flag?: string
          hospital_id?: string | null
          id?: string
          note?: string | null
          patient_id?: string | null
          reference_range?: string | null
          reported_at?: string
          reported_by?: string | null
          test_order_id?: string
          unit?: string | null
          value_numeric?: number | null
          value_text?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lab_results_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lab_results_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lab_results_reported_by_fkey"
            columns: ["reported_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lab_results_test_order_id_fkey"
            columns: ["test_order_id"]
            isOneToOne: false
            referencedRelation: "test_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      locum_jobs: {
        Row: {
          created_at: string
          employment_type: string
          end_time: string | null
          expires_at: string | null
          filled_with: string | null
          hospital_id: string
          hours: number | null
          id: string
          lga: string | null
          notes: string | null
          posted_by: string
          rate_per_hour: number
          specialty_id: string | null
          start_time: string | null
          starts_on: string
          state: string
          status: string
          total_amount: number | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          employment_type?: string
          end_time?: string | null
          expires_at?: string | null
          filled_with?: string | null
          hospital_id: string
          hours?: number | null
          id?: string
          lga?: string | null
          notes?: string | null
          posted_by: string
          rate_per_hour: number
          specialty_id?: string | null
          start_time?: string | null
          starts_on: string
          state: string
          status?: string
          total_amount?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          employment_type?: string
          end_time?: string | null
          expires_at?: string | null
          filled_with?: string | null
          hospital_id?: string
          hours?: number | null
          id?: string
          lga?: string | null
          notes?: string | null
          posted_by?: string
          rate_per_hour?: number
          specialty_id?: string | null
          start_time?: string | null
          starts_on?: string
          state?: string
          status?: string
          total_amount?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "locum_jobs_filled_with_fkey"
            columns: ["filled_with"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "locum_jobs_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "locum_jobs_posted_by_fkey"
            columns: ["posted_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "locum_jobs_specialty_id_fkey"
            columns: ["specialty_id"]
            isOneToOne: false
            referencedRelation: "specialties"
            referencedColumns: ["id"]
          },
        ]
      }
      locum_responses: {
        Row: {
          counter_rate: number | null
          created_at: string
          doctor_user_id: string
          effective_rate: number
          id: string
          job_id: string
          kind: string
          message: string | null
          selected_at: string | null
        }
        Insert: {
          counter_rate?: number | null
          created_at?: string
          doctor_user_id: string
          effective_rate: number
          id?: string
          job_id: string
          kind: string
          message?: string | null
          selected_at?: string | null
        }
        Update: {
          counter_rate?: number | null
          created_at?: string
          doctor_user_id?: string
          effective_rate?: number
          id?: string
          job_id?: string
          kind?: string
          message?: string | null
          selected_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "locum_responses_doctor_user_id_fkey"
            columns: ["doctor_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "locum_responses_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "locum_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          id: string
          sender_auth_id: string | null
          sender_member_id: string | null
          sender_name: string | null
          sender_role: string | null
        }
        Insert: {
          body: string
          conversation_id: string
          created_at?: string
          id?: string
          sender_auth_id?: string | null
          sender_member_id?: string | null
          sender_name?: string | null
          sender_role?: string | null
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
          sender_auth_id?: string | null
          sender_member_id?: string | null
          sender_name?: string | null
          sender_role?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_member_id_fkey"
            columns: ["sender_member_id"]
            isOneToOne: false
            referencedRelation: "conversation_members"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string
          created_at: string | null
          data: Json | null
          id: string
          is_read: boolean | null
          sent_at: string | null
          sent_via: string[] | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          body: string
          created_at?: string | null
          data?: Json | null
          id?: string
          is_read?: boolean | null
          sent_at?: string | null
          sent_via?: string[] | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string | null
          data?: Json | null
          id?: string
          is_read?: boolean | null
          sent_at?: string | null
          sent_via?: string[] | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      patient_medical_history: {
        Row: {
          allergies: string[]
          conditions: string[]
          family_history: string | null
          id: string
          medications: string | null
          other_allergies: string | null
          other_conditions: string | null
          patient_id: string
          surgeries: string | null
          updated_at: string
        }
        Insert: {
          allergies?: string[]
          conditions?: string[]
          family_history?: string | null
          id?: string
          medications?: string | null
          other_allergies?: string | null
          other_conditions?: string | null
          patient_id: string
          surgeries?: string | null
          updated_at?: string
        }
        Update: {
          allergies?: string[]
          conditions?: string[]
          family_history?: string | null
          id?: string
          medications?: string | null
          other_allergies?: string | null
          other_conditions?: string | null
          patient_id?: string
          surgeries?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "patient_medical_history_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          appointment_id: string | null
          created_at: string | null
          currency: string
          failure_reason: string | null
          hospital_id: string
          hospital_payout: number | null
          id: string
          metadata: Json | null
          method: string | null
          paid_at: string | null
          patient_id: string
          paystack_access_code: string | null
          paystack_ref: string | null
          platform_fee: number
          refund_reason: string | null
          refunded_at: string | null
          status: string
          verified_at: string | null
          webhook_event: string | null
        }
        Insert: {
          amount: number
          appointment_id?: string | null
          created_at?: string | null
          currency?: string
          failure_reason?: string | null
          hospital_id: string
          hospital_payout?: number | null
          id?: string
          metadata?: Json | null
          method?: string | null
          paid_at?: string | null
          patient_id: string
          paystack_access_code?: string | null
          paystack_ref?: string | null
          platform_fee?: number
          refund_reason?: string | null
          refunded_at?: string | null
          status?: string
          verified_at?: string | null
          webhook_event?: string | null
        }
        Update: {
          amount?: number
          appointment_id?: string | null
          created_at?: string | null
          currency?: string
          failure_reason?: string | null
          hospital_id?: string
          hospital_payout?: number | null
          id?: string
          metadata?: Json | null
          method?: string | null
          paid_at?: string | null
          patient_id?: string
          paystack_access_code?: string | null
          paystack_ref?: string | null
          platform_fee?: number
          refund_reason?: string | null
          refunded_at?: string | null
          status?: string
          verified_at?: string | null
          webhook_event?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments_with_vitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      payouts: {
        Row: {
          amount: number
          bank_account: string | null
          booking_count: number | null
          created_at: string | null
          hospital_id: string
          id: string
          paid_at: string | null
          period_end: string
          period_start: string
          status: string
          transfer_ref: string | null
        }
        Insert: {
          amount: number
          bank_account?: string | null
          booking_count?: number | null
          created_at?: string | null
          hospital_id: string
          id?: string
          paid_at?: string | null
          period_end: string
          period_start: string
          status?: string
          transfer_ref?: string | null
        }
        Update: {
          amount?: number
          bank_account?: string | null
          booking_count?: number | null
          created_at?: string | null
          hospital_id?: string
          id?: string
          paid_at?: string | null
          period_end?: string
          period_start?: string
          status?: string
          transfer_ref?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payouts_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_admins: {
        Row: {
          granted_at: string
          granted_by: string | null
          id: string
          is_active: boolean
          revoked_at: string | null
          user_id: string
        }
        Insert: {
          granted_at?: string
          granted_by?: string | null
          id?: string
          is_active?: boolean
          revoked_at?: string | null
          user_id: string
        }
        Update: {
          granted_at?: string
          granted_by?: string | null
          id?: string
          is_active?: boolean
          revoked_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_admins_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_admins_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      prescriptions: {
        Row: {
          appointment_id: string
          created_at: string
          dispensed_at: string | null
          doctor_id: string | null
          dose: string | null
          drug_name: string
          duration_days: number | null
          frequency: string | null
          hospital_id: string | null
          id: string
          instructions: string | null
          patient_id: string | null
          quantity: number | null
          status: string
          updated_at: string
        }
        Insert: {
          appointment_id: string
          created_at?: string
          dispensed_at?: string | null
          doctor_id?: string | null
          dose?: string | null
          drug_name: string
          duration_days?: number | null
          frequency?: string | null
          hospital_id?: string | null
          id?: string
          instructions?: string | null
          patient_id?: string | null
          quantity?: number | null
          status?: string
          updated_at?: string
        }
        Update: {
          appointment_id?: string
          created_at?: string
          dispensed_at?: string | null
          doctor_id?: string | null
          dose?: string | null
          drug_name?: string
          duration_days?: number | null
          frequency?: string | null
          hospital_id?: string | null
          id?: string
          instructions?: string | null
          patient_id?: string | null
          quantity?: number | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prescriptions_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prescriptions_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments_with_vitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prescriptions_doctor_id_fkey"
            columns: ["doctor_id"]
            isOneToOne: false
            referencedRelation: "doctors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prescriptions_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prescriptions_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limit_counters: {
        Row: {
          count: number
          key: string
          updated_at: string
          window_bucket: number
        }
        Insert: {
          count?: number
          key: string
          updated_at?: string
          window_bucket: number
        }
        Update: {
          count?: number
          key?: string
          updated_at?: string
          window_bucket?: number
        }
        Relationships: []
      }
      reviews: {
        Row: {
          appointment_id: string
          body: string | null
          created_at: string | null
          doctor_id: string
          hospital_id: string
          hospital_reply: string | null
          id: string
          is_visible: boolean | null
          patient_id: string
          rating: number
          replied_at: string | null
        }
        Insert: {
          appointment_id: string
          body?: string | null
          created_at?: string | null
          doctor_id: string
          hospital_id: string
          hospital_reply?: string | null
          id?: string
          is_visible?: boolean | null
          patient_id: string
          rating: number
          replied_at?: string | null
        }
        Update: {
          appointment_id?: string
          body?: string | null
          created_at?: string | null
          doctor_id?: string
          hospital_id?: string
          hospital_reply?: string | null
          id?: string
          is_visible?: boolean | null
          patient_id?: string
          rating?: number
          replied_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reviews_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: true
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: true
            referencedRelation: "appointments_with_vitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_doctor_id_fkey"
            columns: ["doctor_id"]
            isOneToOne: false
            referencedRelation: "doctors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      services: {
        Row: {
          base_price: number | null
          clinic_id: string | null
          created_at: string | null
          description: string | null
          duration_mins: number | null
          hospital_id: string
          id: string
          is_active: boolean | null
          name: string
          specialty_id: string | null
          virtual_price: number | null
        }
        Insert: {
          base_price?: number | null
          clinic_id?: string | null
          created_at?: string | null
          description?: string | null
          duration_mins?: number | null
          hospital_id: string
          id?: string
          is_active?: boolean | null
          name: string
          specialty_id?: string | null
          virtual_price?: number | null
        }
        Update: {
          base_price?: number | null
          clinic_id?: string | null
          created_at?: string | null
          description?: string | null
          duration_mins?: number | null
          hospital_id?: string
          id?: string
          is_active?: boolean | null
          name?: string
          specialty_id?: string | null
          virtual_price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "services_clinic_id_fkey"
            columns: ["clinic_id"]
            isOneToOne: false
            referencedRelation: "hospital_clinics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "services_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "services_specialty_id_fkey"
            columns: ["specialty_id"]
            isOneToOne: false
            referencedRelation: "specialties"
            referencedColumns: ["id"]
          },
        ]
      }
      signup_verifications: {
        Row: {
          attempts: number
          channel: string
          claim_token: string | null
          code_hash: string
          consumed_at: string | null
          created_at: string
          destination: string
          expires_at: string
          id: string
          verified_at: string | null
        }
        Insert: {
          attempts?: number
          channel: string
          claim_token?: string | null
          code_hash: string
          consumed_at?: string | null
          created_at?: string
          destination: string
          expires_at: string
          id?: string
          verified_at?: string | null
        }
        Update: {
          attempts?: number
          channel?: string
          claim_token?: string | null
          code_hash?: string
          consumed_at?: string | null
          created_at?: string
          destination?: string
          expires_at?: string
          id?: string
          verified_at?: string | null
        }
        Relationships: []
      }
      slot_overrides: {
        Row: {
          created_at: string | null
          doctor_id: string
          id: string
          is_blocked: boolean | null
          override_date: string
          reason: string | null
        }
        Insert: {
          created_at?: string | null
          doctor_id: string
          id?: string
          is_blocked?: boolean | null
          override_date: string
          reason?: string | null
        }
        Update: {
          created_at?: string | null
          doctor_id?: string
          id?: string
          is_blocked?: boolean | null
          override_date?: string
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "slot_overrides_doctor_id_fkey"
            columns: ["doctor_id"]
            isOneToOne: false
            referencedRelation: "doctors"
            referencedColumns: ["id"]
          },
        ]
      }
      spatial_ref_sys: {
        Row: {
          auth_name: string | null
          auth_srid: number | null
          proj4text: string | null
          srid: number
          srtext: string | null
        }
        Insert: {
          auth_name?: string | null
          auth_srid?: number | null
          proj4text?: string | null
          srid: number
          srtext?: string | null
        }
        Update: {
          auth_name?: string | null
          auth_srid?: number | null
          proj4text?: string | null
          srid?: number
          srtext?: string | null
        }
        Relationships: []
      }
      specialties: {
        Row: {
          icon: string | null
          id: string
          is_active: boolean | null
          name: string
          slug: string
          sort_order: number | null
        }
        Insert: {
          icon?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          slug: string
          sort_order?: number | null
        }
        Update: {
          icon?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          slug?: string
          sort_order?: number | null
        }
        Relationships: []
      }
      staff_shifts: {
        Row: {
          created_at: string
          created_by: string | null
          ends_at: string
          hospital_id: string
          id: string
          notes: string | null
          role_label: string
          starts_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          ends_at: string
          hospital_id: string
          id?: string
          notes?: string | null
          role_label?: string
          starts_at: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          ends_at?: string
          hospital_id?: string
          id?: string
          notes?: string | null
          role_label?: string
          starts_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_shifts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_shifts_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_shifts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_plans: {
        Row: {
          created_at: string | null
          display_name: string
          features: Json | null
          id: string
          is_active: boolean | null
          max_doctors: number | null
          max_monthly_bookings: number | null
          name: string
          price_annual: number | null
          price_monthly: number
          sort_order: number | null
        }
        Insert: {
          created_at?: string | null
          display_name: string
          features?: Json | null
          id?: string
          is_active?: boolean | null
          max_doctors?: number | null
          max_monthly_bookings?: number | null
          name: string
          price_annual?: number | null
          price_monthly: number
          sort_order?: number | null
        }
        Update: {
          created_at?: string | null
          display_name?: string
          features?: Json | null
          id?: string
          is_active?: boolean | null
          max_doctors?: number | null
          max_monthly_bookings?: number | null
          name?: string
          price_annual?: number | null
          price_monthly?: number
          sort_order?: number | null
        }
        Relationships: []
      }
      support_tickets: {
        Row: {
          created_at: string | null
          email: string | null
          id: string
          message: string
          status: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string | null
          email?: string | null
          id?: string
          message: string
          status?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          email?: string | null
          id?: string
          message?: string
          status?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      test_orders: {
        Row: {
          appointment_id: string
          collected_at: string | null
          created_at: string
          doctor_id: string | null
          hospital_id: string | null
          id: string
          instructions: string | null
          patient_id: string | null
          specimen: string | null
          status: string
          test_name: string
          updated_at: string
          urgency: string
        }
        Insert: {
          appointment_id: string
          collected_at?: string | null
          created_at?: string
          doctor_id?: string | null
          hospital_id?: string | null
          id?: string
          instructions?: string | null
          patient_id?: string | null
          specimen?: string | null
          status?: string
          test_name: string
          updated_at?: string
          urgency?: string
        }
        Update: {
          appointment_id?: string
          collected_at?: string | null
          created_at?: string
          doctor_id?: string | null
          hospital_id?: string | null
          id?: string
          instructions?: string | null
          patient_id?: string | null
          specimen?: string | null
          status?: string
          test_name?: string
          updated_at?: string
          urgency?: string
        }
        Relationships: [
          {
            foreignKeyName: "test_orders_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "test_orders_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments_with_vitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "test_orders_doctor_id_fkey"
            columns: ["doctor_id"]
            isOneToOne: false
            referencedRelation: "doctors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "test_orders_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "test_orders_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      time_slots: {
        Row: {
          booked_count: number | null
          created_at: string | null
          doctor_id: string
          end_time: string
          hospital_id: string
          id: string
          is_available: boolean | null
          is_virtual: boolean | null
          max_capacity: number | null
          slot_date: string
          start_time: string
        }
        Insert: {
          booked_count?: number | null
          created_at?: string | null
          doctor_id: string
          end_time: string
          hospital_id: string
          id?: string
          is_available?: boolean | null
          is_virtual?: boolean | null
          max_capacity?: number | null
          slot_date: string
          start_time: string
        }
        Update: {
          booked_count?: number | null
          created_at?: string | null
          doctor_id?: string
          end_time?: string
          hospital_id?: string
          id?: string
          is_available?: boolean | null
          is_virtual?: boolean | null
          max_capacity?: number | null
          slot_date?: string
          start_time?: string
        }
        Relationships: [
          {
            foreignKeyName: "time_slots_doctor_id_fkey"
            columns: ["doctor_id"]
            isOneToOne: false
            referencedRelation: "doctors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_slots_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      transport_events: {
        Row: {
          actor_id: string | null
          actor_role: string | null
          from_status: string | null
          id: number
          location: unknown
          note: string | null
          occurred_at: string
          request_id: string
          to_status: string
        }
        Insert: {
          actor_id?: string | null
          actor_role?: string | null
          from_status?: string | null
          id?: number
          location?: unknown
          note?: string | null
          occurred_at?: string
          request_id: string
          to_status: string
        }
        Update: {
          actor_id?: string | null
          actor_role?: string | null
          from_status?: string | null
          id?: number
          location?: unknown
          note?: string | null
          occurred_at?: string
          request_id?: string
          to_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "transport_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transport_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "transport_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      transport_invoices: {
        Row: {
          base_fee: number
          callout_fee: number
          commission: number
          created_at: string | null
          distance_charge: number
          distance_km: number | null
          id: string
          on_scene_charge: number
          on_scene_minutes: number | null
          provider_id: string
          provider_payout: number
          request_id: string
          settlement_path: string
          total: number
        }
        Insert: {
          base_fee?: number
          callout_fee?: number
          commission?: number
          created_at?: string | null
          distance_charge?: number
          distance_km?: number | null
          id?: string
          on_scene_charge?: number
          on_scene_minutes?: number | null
          provider_id: string
          provider_payout?: number
          request_id: string
          settlement_path: string
          total: number
        }
        Update: {
          base_fee?: number
          callout_fee?: number
          commission?: number
          created_at?: string | null
          distance_charge?: number
          distance_km?: number | null
          id?: string
          on_scene_charge?: number
          on_scene_minutes?: number | null
          provider_id?: string
          provider_payout?: number
          request_id?: string
          settlement_path?: string
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "transport_invoices_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ambulance_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transport_invoices_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ambulance_providers_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transport_invoices_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "transport_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      transport_patient_location: {
        Row: {
          accuracy_m: number | null
          location: unknown
          received_at: string
          recorded_at: string
          request_id: string
        }
        Insert: {
          accuracy_m?: number | null
          location: unknown
          received_at?: string
          recorded_at: string
          request_id: string
        }
        Update: {
          accuracy_m?: number | null
          location?: unknown
          received_at?: string
          recorded_at?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transport_patient_location_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "transport_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      transport_rate_cards: {
        Row: {
          base_fee: number
          callout_fee: number
          effective_from: string
          effective_to: string | null
          id: string
          per_km: number
          per_minute_on_scene: number
          provider_id: string
          unit_tier: string
        }
        Insert: {
          base_fee: number
          callout_fee?: number
          effective_from?: string
          effective_to?: string | null
          id?: string
          per_km?: number
          per_minute_on_scene?: number
          provider_id: string
          unit_tier: string
        }
        Update: {
          base_fee?: number
          callout_fee?: number
          effective_from?: string
          effective_to?: string | null
          id?: string
          per_km?: number
          per_minute_on_scene?: number
          provider_id?: string
          unit_tier?: string
        }
        Relationships: [
          {
            foreignKeyName: "transport_rate_cards_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ambulance_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transport_rate_cards_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ambulance_providers_public"
            referencedColumns: ["id"]
          },
        ]
      }
      transport_requests: {
        Row: {
          appointment_id: string | null
          assigned_unit_id: string | null
          booking_ref: string
          caller_patient_name: string | null
          cancellation_reason: string | null
          clinical_summary: string | null
          completed_at: string | null
          contact_phone: string
          created_at: string | null
          dependent_id: string | null
          destination_clinic_id: string | null
          destination_hospital_id: string | null
          disposition: string | null
          eta_seconds: number | null
          eta_updated_at: string | null
          failure_reason: string | null
          id: string
          matched_at: string | null
          origin_hospital_id: string | null
          patient_id: string | null
          payment_method: string | null
          pickup_address: string | null
          pickup_notes: string | null
          pickup_point: unknown
          request_type: string
          requester_id: string
          requester_relationship: string | null
          required_capabilities: string[]
          required_tier: string
          route_polyline: string | null
          scheduled_for: string | null
          search_deadline_at: string | null
          status: string
          symptom_description: string | null
          triage_level: number | null
          updated_at: string | null
        }
        Insert: {
          appointment_id?: string | null
          assigned_unit_id?: string | null
          booking_ref: string
          caller_patient_name?: string | null
          cancellation_reason?: string | null
          clinical_summary?: string | null
          completed_at?: string | null
          contact_phone: string
          created_at?: string | null
          dependent_id?: string | null
          destination_clinic_id?: string | null
          destination_hospital_id?: string | null
          disposition?: string | null
          eta_seconds?: number | null
          eta_updated_at?: string | null
          failure_reason?: string | null
          id?: string
          matched_at?: string | null
          origin_hospital_id?: string | null
          patient_id?: string | null
          payment_method?: string | null
          pickup_address?: string | null
          pickup_notes?: string | null
          pickup_point: unknown
          request_type: string
          requester_id: string
          requester_relationship?: string | null
          required_capabilities?: string[]
          required_tier?: string
          route_polyline?: string | null
          scheduled_for?: string | null
          search_deadline_at?: string | null
          status: string
          symptom_description?: string | null
          triage_level?: number | null
          updated_at?: string | null
        }
        Update: {
          appointment_id?: string | null
          assigned_unit_id?: string | null
          booking_ref?: string
          caller_patient_name?: string | null
          cancellation_reason?: string | null
          clinical_summary?: string | null
          completed_at?: string | null
          contact_phone?: string
          created_at?: string | null
          dependent_id?: string | null
          destination_clinic_id?: string | null
          destination_hospital_id?: string | null
          disposition?: string | null
          eta_seconds?: number | null
          eta_updated_at?: string | null
          failure_reason?: string | null
          id?: string
          matched_at?: string | null
          origin_hospital_id?: string | null
          patient_id?: string | null
          payment_method?: string | null
          pickup_address?: string | null
          pickup_notes?: string | null
          pickup_point?: unknown
          request_type?: string
          requester_id?: string
          requester_relationship?: string | null
          required_capabilities?: string[]
          required_tier?: string
          route_polyline?: string | null
          scheduled_for?: string | null
          search_deadline_at?: string | null
          status?: string
          symptom_description?: string | null
          triage_level?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transport_requests_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transport_requests_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments_with_vitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transport_requests_assigned_unit_id_fkey"
            columns: ["assigned_unit_id"]
            isOneToOne: false
            referencedRelation: "ambulances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transport_requests_dependent_id_fkey"
            columns: ["dependent_id"]
            isOneToOne: false
            referencedRelation: "dependents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transport_requests_destination_clinic_id_fkey"
            columns: ["destination_clinic_id"]
            isOneToOne: false
            referencedRelation: "hospital_clinics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transport_requests_destination_hospital_id_fkey"
            columns: ["destination_hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transport_requests_origin_hospital_id_fkey"
            columns: ["origin_hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transport_requests_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transport_requests_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      user_consents: {
        Row: {
          created_at: string
          granted_at: string
          id: string
          kind: string
          policy_version: string
          revoked_at: string | null
          source: string
          user_id: string
        }
        Insert: {
          created_at?: string
          granted_at?: string
          id?: string
          kind: string
          policy_version: string
          revoked_at?: string | null
          source?: string
          user_id: string
        }
        Update: {
          created_at?: string
          granted_at?: string
          id?: string
          kind?: string
          policy_version?: string
          revoked_at?: string | null
          source?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_consents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      user_devices: {
        Row: {
          app: string | null
          app_version: string | null
          created_at: string
          id: string
          install_id: string
          label: string | null
          last_seen_at: string
          platform: string | null
          user_id: string
        }
        Insert: {
          app?: string | null
          app_version?: string | null
          created_at?: string
          id?: string
          install_id: string
          label?: string | null
          last_seen_at?: string
          platform?: string | null
          user_id: string
        }
        Update: {
          app?: string | null
          app_version?: string | null
          created_at?: string
          id?: string
          install_id?: string
          label?: string | null
          last_seen_at?: string
          platform?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_devices_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      user_insurance: {
        Row: {
          created_at: string | null
          group_number: string | null
          id: string
          member_id: string
          plan_name: string | null
          provider: string
          updated_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          group_number?: string | null
          id?: string
          member_id: string
          plan_name?: string | null
          provider: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          group_number?: string | null
          id?: string
          member_id?: string
          plan_name?: string | null
          provider?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_insurance_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          active_hospital_id: string | null
          address: string | null
          auth_id: string | null
          avatar_url: string | null
          blood_group: string | null
          city: string | null
          country: string | null
          created_at: string | null
          date_of_birth: string | null
          doctor_code: string
          email: string
          first_name: string | null
          full_name: string
          gender: string | null
          id: string
          is_verified: boolean | null
          last_name: string | null
          middle_name: string | null
          patient_code: string
          patient_id: string | null
          patient_number: string | null
          phone: string | null
          push_token: string | null
          state: string | null
          title: string | null
          updated_at: string | null
        }
        Insert: {
          active_hospital_id?: string | null
          address?: string | null
          auth_id?: string | null
          avatar_url?: string | null
          blood_group?: string | null
          city?: string | null
          country?: string | null
          created_at?: string | null
          date_of_birth?: string | null
          doctor_code: string
          email: string
          first_name?: string | null
          full_name: string
          gender?: string | null
          id?: string
          is_verified?: boolean | null
          last_name?: string | null
          middle_name?: string | null
          patient_code: string
          patient_id?: string | null
          patient_number?: string | null
          phone?: string | null
          push_token?: string | null
          state?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Update: {
          active_hospital_id?: string | null
          address?: string | null
          auth_id?: string | null
          avatar_url?: string | null
          blood_group?: string | null
          city?: string | null
          country?: string | null
          created_at?: string | null
          date_of_birth?: string | null
          doctor_code?: string
          email?: string
          first_name?: string | null
          full_name?: string
          gender?: string | null
          id?: string
          is_verified?: boolean | null
          last_name?: string | null
          middle_name?: string | null
          patient_code?: string
          patient_id?: string | null
          patient_number?: string | null
          phone?: string | null
          push_token?: string | null
          state?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "users_active_hospital_id_fkey"
            columns: ["active_hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      virtual_sessions: {
        Row: {
          appointment_id: string
          created_at: string | null
          duration_secs: number | null
          ended_at: string | null
          guest_token: string | null
          host_token: string | null
          id: string
          recording_url: string | null
          room_name: string | null
          room_url: string | null
          started_at: string | null
          status: string
        }
        Insert: {
          appointment_id: string
          created_at?: string | null
          duration_secs?: number | null
          ended_at?: string | null
          guest_token?: string | null
          host_token?: string | null
          id?: string
          recording_url?: string | null
          room_name?: string | null
          room_url?: string | null
          started_at?: string | null
          status?: string
        }
        Update: {
          appointment_id?: string
          created_at?: string | null
          duration_secs?: number | null
          ended_at?: string | null
          guest_token?: string | null
          host_token?: string | null
          id?: string
          recording_url?: string | null
          room_name?: string | null
          room_url?: string | null
          started_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "virtual_sessions_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: true
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "virtual_sessions_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: true
            referencedRelation: "appointments_with_vitals"
            referencedColumns: ["id"]
          },
        ]
      }
      vitals_audit_log: {
        Row: {
          appointment_id: string
          blood_sugar: number | null
          bmi: number | null
          bp_diastolic: number | null
          bp_systolic: number | null
          height_cm: number | null
          id: string
          recorded_at: string
          recorded_by_auth_id: string | null
          weight_kg: number | null
        }
        Insert: {
          appointment_id: string
          blood_sugar?: number | null
          bmi?: number | null
          bp_diastolic?: number | null
          bp_systolic?: number | null
          height_cm?: number | null
          id?: string
          recorded_at?: string
          recorded_by_auth_id?: string | null
          weight_kg?: number | null
        }
        Update: {
          appointment_id?: string
          blood_sugar?: number | null
          bmi?: number | null
          bp_diastolic?: number | null
          bp_systolic?: number | null
          height_cm?: number | null
          id?: string
          recorded_at?: string
          recorded_by_auth_id?: string | null
          weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "vitals_audit_log_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vitals_audit_log_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments_with_vitals"
            referencedColumns: ["id"]
          },
        ]
      }
      wallet_transactions: {
        Row: {
          amount_kobo: number
          appointment_id: string | null
          balance_after_kobo: number | null
          created_at: string
          description: string | null
          id: string
          paystack_ref: string | null
          status: string
          type: string
          user_id: string
        }
        Insert: {
          amount_kobo: number
          appointment_id?: string | null
          balance_after_kobo?: number | null
          created_at?: string
          description?: string | null
          id?: string
          paystack_ref?: string | null
          status?: string
          type: string
          user_id: string
        }
        Update: {
          amount_kobo?: number
          appointment_id?: string | null
          balance_after_kobo?: number | null
          created_at?: string
          description?: string | null
          id?: string
          paystack_ref?: string | null
          status?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallet_transactions_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments_with_vitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      wallets: {
        Row: {
          balance_kobo: number
          updated_at: string
          user_id: string
        }
        Insert: {
          balance_kobo?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          balance_kobo?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      ambulance_providers_public: {
        Row: {
          id: string | null
          is_verified: boolean | null
          name: string | null
          provider_type: string | null
        }
        Insert: {
          id?: string | null
          is_verified?: boolean | null
          name?: string | null
          provider_type?: string | null
        }
        Update: {
          id?: string | null
          is_verified?: boolean | null
          name?: string | null
          provider_type?: string | null
        }
        Relationships: []
      }
      appointments_with_vitals: {
        Row: {
          appointment_date: string | null
          approval_note: string | null
          approval_status: string | null
          assigned_doctor_id: string | null
          booked_by_staff_id: string | null
          booking_mode: string | null
          booking_ref: string | null
          cancellation_reason: string | null
          cancelled_at: string | null
          check_in_date: string | null
          clinic_id: string | null
          consult_duration_secs: number | null
          consult_ended_at: string | null
          consult_started_at: string | null
          created_at: string | null
          dependent_id: string | null
          diagnosis: string | null
          doctor_id: string | null
          doctor_notes: string | null
          emr_record_id: string | null
          emr_synced: boolean | null
          estimated_wait: number | null
          evidence_url: string | null
          hospital_id: string | null
          id: string | null
          no_show_at: string | null
          patient_id: string | null
          prescription_url: string | null
          queue_position: number | null
          reason: string | null
          refund_pct: number | null
          reminder_sent_1h: boolean | null
          reminder_sent_24h: boolean | null
          reschedule_deadline: string | null
          rescheduled_from: string | null
          service_id: string | null
          slot_id: string | null
          start_time: string | null
          status: string | null
          symptom_description: string | null
          type: string | null
          updated_at: string | null
          urgency: string | null
          vitals_blood_sugar: number | null
          vitals_bmi: number | null
          vitals_bp_diastolic: number | null
          vitals_bp_systolic: number | null
          vitals_height_cm: number | null
          vitals_recorded_at: string | null
          vitals_recorded_by_auth_id: string | null
          vitals_weight_kg: number | null
          walkin_patient_name: string | null
          walkin_patient_phone: string | null
        }
        Relationships: [
          {
            foreignKeyName: "appointments_assigned_doctor_id_fkey"
            columns: ["assigned_doctor_id"]
            isOneToOne: false
            referencedRelation: "doctors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_booked_by_staff_id_fkey"
            columns: ["booked_by_staff_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_clinic_id_fkey"
            columns: ["clinic_id"]
            isOneToOne: false
            referencedRelation: "hospital_clinics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_dependent_id_fkey"
            columns: ["dependent_id"]
            isOneToOne: false
            referencedRelation: "dependents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_doctor_id_fkey"
            columns: ["doctor_id"]
            isOneToOne: false
            referencedRelation: "doctors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_rescheduled_from_fkey"
            columns: ["rescheduled_from"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_rescheduled_from_fkey"
            columns: ["rescheduled_from"]
            isOneToOne: false
            referencedRelation: "appointments_with_vitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_slot_id_fkey"
            columns: ["slot_id"]
            isOneToOne: false
            referencedRelation: "time_slots"
            referencedColumns: ["id"]
          },
        ]
      }
      emergency_directory_public: {
        Row: {
          alt_phone: string | null
          city: string | null
          country: string | null
          id: string | null
          kind: string | null
          last_verified_at: string | null
          latitude: number | null
          longitude: number | null
          name: string | null
          notes: string | null
          phone: string | null
          priority: number | null
          state: string | null
        }
        Insert: {
          alt_phone?: string | null
          city?: string | null
          country?: string | null
          id?: string | null
          kind?: string | null
          last_verified_at?: string | null
          latitude?: number | null
          longitude?: number | null
          name?: string | null
          notes?: string | null
          phone?: string | null
          priority?: number | null
          state?: string | null
        }
        Update: {
          alt_phone?: string | null
          city?: string | null
          country?: string | null
          id?: string | null
          kind?: string | null
          last_verified_at?: string | null
          latitude?: number | null
          longitude?: number | null
          name?: string | null
          notes?: string | null
          phone?: string | null
          priority?: number | null
          state?: string | null
        }
        Relationships: []
      }
      geography_columns: {
        Row: {
          coord_dimension: number | null
          f_geography_column: unknown
          f_table_catalog: unknown
          f_table_name: unknown
          f_table_schema: unknown
          srid: number | null
          type: string | null
        }
        Relationships: []
      }
      geometry_columns: {
        Row: {
          coord_dimension: number | null
          f_geometry_column: unknown
          f_table_catalog: string | null
          f_table_name: unknown
          f_table_schema: unknown
          srid: number | null
          type: string | null
        }
        Insert: {
          coord_dimension?: number | null
          f_geometry_column?: unknown
          f_table_catalog?: string | null
          f_table_name?: unknown
          f_table_schema?: unknown
          srid?: number | null
          type?: string | null
        }
        Update: {
          coord_dimension?: number | null
          f_geometry_column?: unknown
          f_table_catalog?: string | null
          f_table_name?: unknown
          f_table_schema?: unknown
          srid?: number | null
          type?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      // ── Hand-written, 2026-11-29 (see the note in Tables) ──────────────────
      am_i_caregiver: { Args: never; Returns: boolean }
      may_see_adherence: {
        Args: { p_patient_id: string }
        Returns: boolean
      }
      shared_care_schedule: {
        Args: { p_patient_id: string }
        Returns: {
          cadence: string
          due_on: string | null
          ends_on: string | null
          measure: string | null
          plan_id: string
          plan_starts_on: string
          task_id: string
          times_per_period: number
        }[]
      }
      shared_care_times: {
        Args: { p_patient_id: string }
        Returns: {
          day_of_month: number | null
          day_of_week: number | null
          enabled: boolean
          slot: number
          task_id: string
          time_of_day: string
        }[]
      }
      shared_care_logs: {
        Args: { p_patient_id: string; p_since: string }
        Returns: {
          done_on: string
          slot: number
          task_id: string
        }[]
      }
      my_caregiver_client_ids: { Args: never; Returns: string[] }
      my_caregiver_recordable_ids: { Args: never; Returns: string[] }
      shared_with_me: {
        Args: { p_min_scope?: string }
        Returns: string[]
      }
      due_appointment_reminders: {
        Args: { p_limit?: number }
        Returns: {
          already_answered: boolean
          appointment_id: string
          appt_date: string
          end_time: string | null
          hospital_name: string | null
          kind: string
          patient_id: string
          start_time: string | null
        }[]
      }
      _postgis_deprecate: {
        Args: { newname: string; oldname: string; version: string }
        Returns: undefined
      }
      _postgis_index_extent: {
        Args: { col: string; tbl: unknown }
        Returns: unknown
      }
      _postgis_pgsql_version: { Args: never; Returns: string }
      _postgis_scripts_pgsql_version: { Args: never; Returns: string }
      _postgis_selectivity: {
        Args: { att_name: string; geom: unknown; mode?: string; tbl: unknown }
        Returns: number
      }
      _postgis_stats: {
        Args: { ""?: string; att_name: string; tbl: unknown }
        Returns: string
      }
      _st_3dintersects: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_contains: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_containsproperly: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_coveredby:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      _st_covers:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      _st_crosses: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_dwithin: {
        Args: {
          geog1: unknown
          geog2: unknown
          tolerance: number
          use_spheroid?: boolean
        }
        Returns: boolean
      }
      _st_equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      _st_intersects: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_linecrossingdirection: {
        Args: { line1: unknown; line2: unknown }
        Returns: number
      }
      _st_longestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      _st_maxdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      _st_orderingequals: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_overlaps: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_sortablehash: { Args: { geom: unknown }; Returns: number }
      _st_touches: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_voronoi: {
        Args: {
          clip?: unknown
          g1: unknown
          return_polygons?: boolean
          tolerance?: number
        }
        Returns: unknown
      }
      _st_within: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      accept_dispatch_offer: {
        Args: { p_auth_id: string; p_offer_id: string }
        Returns: boolean
      }
      addauth: { Args: { "": string }; Returns: boolean }
      addgeometrycolumn:
        | {
            Args: {
              catalog_name: string
              column_name: string
              new_dim: number
              new_srid_in: number
              new_type: string
              schema_name: string
              table_name: string
              use_typmod?: boolean
            }
            Returns: string
          }
        | {
            Args: {
              column_name: string
              new_dim: number
              new_srid: number
              new_type: string
              schema_name: string
              table_name: string
              use_typmod?: boolean
            }
            Returns: string
          }
        | {
            Args: {
              column_name: string
              new_dim: number
              new_srid: number
              new_type: string
              table_name: string
              use_typmod?: boolean
            }
            Returns: string
          }
      anonymize_user: { Args: { p_user_id: string }; Returns: undefined }
      appointment_caller_is_patient_side: {
        Args: {
          p_assigned_doctor_id: string
          p_doctor_id: string
          p_doctor_user_id: string
          p_hospital_id: string
        }
        Returns: boolean
      }
      assert_can_operate_unit: {
        Args: { p_ambulance_id: string }
        Returns: {
          crew_member_id: string
          crew_tier: string
          hospital_admin_id: string
          provider_admin_id: string
        }[]
      }
      can_manage_ambulance_media: {
        Args: { object_name: string }
        Returns: boolean
      }
      can_manage_hospital_media: {
        Args: { object_name: string }
        Returns: boolean
      }
      can_manage_staff_shifts: {
        Args: { p_hospital: string }
        Returns: boolean
      }
      can_view_patient_profile: {
        Args: { p_patient_id: string }
        Returns: boolean
      }
      cancel_my_transport: {
        Args: { p_reason?: string; p_request_id: string }
        Returns: boolean
      }
      check_ambulance_coverage: { Args: never; Returns: number }
      crew_complete_job: {
        Args: { p_disposition: string; p_request_id: string }
        Returns: boolean
      }
      crew_destination_options: {
        Args: { p_request_id: string }
        Returns: {
          address: string
          bed_space_status: string
          distance_m: number
          hospital_id: string
          is_24_hours: boolean
          is_current: boolean
          name: string
          phone: string
        }[]
      }
      crew_set_destination: {
        Args: { p_hospital_id: string; p_request_id: string }
        Returns: boolean
      }
      crew_update_job_status: {
        Args: { p_new_status: string; p_request_id: string }
        Returns: boolean
      }
      current_doctor_ids: { Args: never; Returns: string[] }
      current_patient_ids: { Args: never; Returns: string[] }
      delete_my_account: { Args: never; Returns: undefined }
      disablelongtransactions: { Args: never; Returns: string }
      dispatch_supply_probe: {
        Args: { p_radius_m?: number; p_request_id: string }
        Returns: Json
      }
      dispatcher_alert_ids_for_hospital: {
        Args: { p_hospital_id: string; p_limit?: number }
        Returns: {
          alert_id: string
        }[]
      }
      dropgeometrycolumn:
        | {
            Args: {
              catalog_name: string
              column_name: string
              schema_name: string
              table_name: string
            }
            Returns: string
          }
        | {
            Args: {
              column_name: string
              schema_name: string
              table_name: string
            }
            Returns: string
          }
        | { Args: { column_name: string; table_name: string }; Returns: string }
      dropgeometrytable:
        | {
            Args: {
              catalog_name: string
              schema_name: string
              table_name: string
            }
            Returns: string
          }
        | { Args: { schema_name: string; table_name: string }; Returns: string }
        | { Args: { table_name: string }; Returns: string }
      emergency_directory_ttl_days: { Args: never; Returns: number }
      enablelongtransactions: { Args: never; Returns: string }
      equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      estimate_unassigned_queue: {
        Args: { p_check_in_date: string; p_clinic_id?: string; p_hospital_id: string }
        Returns: {
          doctors_considered: number
          estimated_wait_min: number
          max_position: number
          min_position: number
        }[]
      }
      expire_locum_jobs: { Args: never; Returns: number }
      expire_overdue_searches: { Args: never; Returns: number }
      expire_stale_offers: { Args: never; Returns: number }
      find_candidate_units: {
        Args: { p_limit?: number; p_radius_m?: number; p_request_id: string }
        Returns: {
          capabilities: string[]
          crew_tier: string
          current_lat: number
          current_lng: number
          last_dispatched_at: string
          location_age_seconds: number
          provider_hospital_id: string
          provider_id: string
          provider_type: string
          reliability_score: number
          shift_ends_at: string
          straight_line_m: number
          unit_id: string
          vehicle_tier: string
        }[]
      }
      flag_stale_tracking: { Args: never; Returns: number }
      fn_get_my_admin_hospital_ids: { Args: never; Returns: string[] }
      generate_doctor_code: { Args: never; Returns: string }
      generate_patient_code: { Args: never; Returns: string }
      generate_transport_ref: { Args: never; Returns: string }
      geometry: { Args: { "": string }; Returns: unknown }
      geometry_above: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_below: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_cmp: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      geometry_contained_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_contains: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_contains_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_distance_box: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      geometry_distance_centroid: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      geometry_eq: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_ge: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_gt: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_le: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_left: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_lt: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overabove: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overbelow: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overlaps: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overlaps_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overleft: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overright: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_right: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_same: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_same_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_within: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geomfromewkt: { Args: { "": string }; Returns: unknown }
      get_daily_booking_count: {
        Args: { p_clinic_id?: string; p_date: string; p_hospital_id: string }
        Returns: boolean
      }
      get_doctor_queue: {
        Args: { p_date: string; p_doctor_id: string; p_today: string }
        Returns: {
          appointment_date: string
          checked_in_at: string
          hospital_id: string
          id: string
          patient_dob: string
          patient_gender: string
          patient_id: string
          patient_name: string
          patient_phone: string
          queue_position: number
          reason: string
          referral_reason: string
          referred_by_doctor_name: string
          referring_clinic_name: string
          referring_hospital_name: string
          requeued_at: string
          start_time: string
          status: string
          type: string
          urgency: string
        }[]
      }
      get_hospital_staff_roster: {
        Args: { p_hospital_id: string }
        Returns: Json
      }
      get_job_patient_location: {
        Args: { p_request_id: string }
        Returns: {
          accuracy_m: number
          lat: number
          lng: number
          recorded_at: string
        }[]
      }
      get_my_active_job: {
        Args: never
        Returns: {
          assigned_unit_id: string
          booking_ref: string
          contact_phone: string
          destination_hospital_id: string
          destination_hospital_name: string
          destination_hospital_phone: string
          eta_seconds: number
          eta_updated_at: string
          pickup_address: string
          pickup_lat: number
          pickup_lng: number
          request_id: string
          status: string
          symptom_description: string
          triage_level: number
        }[]
      }
      get_my_ambulance_admin_profile: {
        Args: never
        Returns: {
          hospital_id: string
          provider_id: string
          provider_name: string
          provider_type: string
          role: string
        }[]
      }
      get_my_crew_profile: {
        Args: never
        Returns: {
          crew_id: string
          crew_role: string
          crew_tier: string
          provider_id: string
          provider_name: string
        }[]
      }
      get_my_crew_runs: {
        Args: { p_limit?: number }
        Returns: {
          booking_ref: string
          cancellation_reason: string
          created_at: string
          destination_name: string
          disposition: string
          ended_at: string
          matched_at: string
          pickup_address: string
          request_id: string
          status: string
          symptom_description: string
          triage_level: number
        }[]
      }
      get_my_crew_stats: {
        Args: never
        Returns: {
          avg_arrival_secs: number
          jobs_completed: number
          member_since: string
        }[]
      }
      get_my_hospital: {
        Args: { p_hospital_id: string }
        Returns: {
          clinic_model: string
          id: string
          name: string
        }[]
      }
      get_my_pending_offers: {
        Args: never
        Returns: {
          ambulance_id: string
          eta_seconds: number
          expires_at: string
          offer_id: string
          pickup_address: string
          pickup_lat: number
          pickup_lng: number
          request_id: string
          score: number
          symptom_description: string
          triage_level: number
        }[]
      }
      get_my_staff_profile: {
        Args: never
        Returns: {
          clinic_id: string
          crew_role: string
          crew_tier: string
          hospital_id: string
          staff_role: string
        }[]
      }
      get_my_transport_details: {
        Args: { p_request_id: string }
        Returns: {
          call_sign: string
          completed_at: string
          destination_address: string
          destination_name: string
          destination_phone: string
          disposition: string
          plate_number: string
          provider_name: string
          provider_phone: string
          vehicle_tier: string
        }[]
      }
      get_my_units: {
        Args: never
        Returns: {
          ambulance_id: string
          call_sign: string
          capabilities: string[]
          home_lat: number
          home_lng: number
          last_ping_at: string
          on_duty: boolean
          plate_number: string
          provider_id: string
          provider_name: string
          seconds_since_ping: number
          shift_ends_at: string
          status: string
          vehicle_tier: string
          visible_to_dispatch: boolean
        }[]
      }
      get_request_patient_latlng: {
        Args: { p_request_id: string }
        Returns: {
          lat: number
          lng: number
          recorded_at: string
        }[]
      }
      get_request_pickup_latlng: {
        Args: { p_request_id: string }
        Returns: {
          lat: number
          lng: number
        }[]
      }
      gettransactionid: { Args: never; Returns: unknown }
      hospital_receive_transport: {
        Args: {
          p_actor_user_id: string
          p_hospital_id: string
          p_request_id: string
        }
        Returns: boolean
      }
      increment_rate_limit: {
        Args: { p_key: string; p_window_bucket: number }
        Returns: number
      }
      increment_slot_booking: { Args: { slot_id: string }; Returns: string }
      invoke_payment_reconcile: { Args: never; Returns: undefined }
      invoke_transport_sweep: { Args: never; Returns: undefined }
      is_conversation_member: { Args: { p_conv: string }; Returns: boolean }
      is_hospital_admin: { Args: { hospital_uuid: string }; Returns: boolean }
      is_hospital_open_now: {
        Args: { p_hospital_id: string }
        Returns: boolean
      }
      longtransactionsenabled: { Args: never; Returns: boolean }
      mark_conversation_read: { Args: { p_conv: string }; Returns: undefined }
      median_job_duration_seconds: {
        Args: { p_min_samples?: number; p_request_type?: string }
        Returns: number
      }
      move_appointment_in_queue: {
        Args: { p_appointment_id: string; p_new_position: number }
        Returns: undefined
      }
      my_crew_unit_for_request: {
        Args: { p_request_id: string }
        Returns: string
      }
      my_member_id: { Args: { p_conv: string }; Returns: string }
      my_staff_hospital_ids: { Args: never; Returns: string[] }
      my_workplace_hospital_ids: { Args: never; Returns: string[] }
      nearby_available_units: {
        Args: {
          p_lat: number
          p_limit?: number
          p_lng: number
          p_radius_m?: number
        }
        Returns: {
          distance_m: number
          lat: number
          lng: number
          tier: string
        }[]
      }
      nearest_unit_stats: {
        Args: { p_request_id: string }
        Returns: {
          active_units_total: number
          nearest_unit_m: number
          on_duty_units_total: number
        }[]
      }
      offline_units_without_shift: { Args: never; Returns: number }
      operational_retention_days: { Args: never; Returns: number }
      owns_care_plan_task: { Args: { p_task_id: string }; Returns: boolean }
      owns_self_care_plan: { Args: { p_plan_id: string }; Returns: boolean }
      populate_geometry_columns:
        | { Args: { tbl_oid: unknown; use_typmod?: boolean }; Returns: number }
        | { Args: { use_typmod?: boolean }; Returns: string }
      postgis_constraint_dims: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string }
        Returns: number
      }
      postgis_constraint_srid: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string }
        Returns: number
      }
      postgis_constraint_type: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string }
        Returns: string
      }
      postgis_extensions_upgrade: { Args: never; Returns: string }
      postgis_full_version: { Args: never; Returns: string }
      postgis_geos_version: { Args: never; Returns: string }
      postgis_lib_build_date: { Args: never; Returns: string }
      postgis_lib_revision: { Args: never; Returns: string }
      postgis_lib_version: { Args: never; Returns: string }
      postgis_libjson_version: { Args: never; Returns: string }
      postgis_liblwgeom_version: { Args: never; Returns: string }
      postgis_libprotobuf_version: { Args: never; Returns: string }
      postgis_libxml_version: { Args: never; Returns: string }
      postgis_proj_version: { Args: never; Returns: string }
      postgis_scripts_build_date: { Args: never; Returns: string }
      postgis_scripts_installed: { Args: never; Returns: string }
      postgis_scripts_released: { Args: never; Returns: string }
      postgis_svn_version: { Args: never; Returns: string }
      postgis_type_name: {
        Args: {
          coord_dimension: number
          geomname: string
          use_new_name?: boolean
        }
        Returns: string
      }
      postgis_version: { Args: never; Returns: string }
      postgis_wagyu_version: { Args: never; Returns: string }
      process_missed_appointments: { Args: never; Returns: undefined }
      purge_expired_operational_data: {
        Args: never
        Returns: {
          locations_deleted: number
          notifications_deleted: number
        }[]
      }
      purge_expired_signup_verifications: { Args: never; Returns: number }
      rank_destination_hospitals: {
        Args: { p_limit?: number; p_radius_m?: number; p_request_id: string }
        Returns: {
          clinic_id: string
          distance_m: number
          has_prior_care: boolean
          hospital_id: string
          hospital_name: string
          is_24_hours: boolean
        }[]
      }
      recompute_denormalised_counters: { Args: never; Returns: undefined }
      record_patient_location: {
        Args: {
          p_accuracy_m?: number
          p_lat: number
          p_lng: number
          p_recorded_at?: string
          p_request_id: string
        }
        Returns: boolean
      }
      record_unit_location: {
        Args: {
          p_accuracy_m: number
          p_ambulance_id: string
          p_heading: number
          p_lat: number
          p_lng: number
          p_recorded_at: string
          p_speed_kmh: number
        }
        Returns: boolean
      }
      refresh_hospital_bed_space: {
        Args: { p_hospital_id: string }
        Returns: undefined
      }
      renumber_doctor_queue: {
        Args: {
          p_check_in_date: string
          p_doctor_id: string
          p_hospital_id: string
        }
        Returns: undefined
      }
      return_to_queue: {
        Args: { p_appointment_id: string }
        Returns: undefined
      }
      set_ambulance_photo: {
        Args: { p_ambulance_id: string; p_url: string }
        Returns: string
      }
      set_conversation_status: {
        Args: { p_conv: string; p_status: string }
        Returns: undefined
      }
      set_unit_duty: {
        Args: {
          p_ambulance_id: string
          p_crew_tier?: string
          p_hours?: number
          p_on_duty: boolean
        }
        Returns: Json
      }
      show_limit: { Args: never; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      st_3dclosestpoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_3ddistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_3dintersects: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_3dlongestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_3dmakebox: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_3dmaxdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_3dshortestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_addpoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_angle:
        | { Args: { line1: unknown; line2: unknown }; Returns: number }
        | {
            Args: { pt1: unknown; pt2: unknown; pt3: unknown; pt4?: unknown }
            Returns: number
          }
      st_area:
        | { Args: { geog: unknown; use_spheroid?: boolean }; Returns: number }
        | { Args: { "": string }; Returns: number }
      st_asencodedpolyline: {
        Args: { geom: unknown; nprecision?: number }
        Returns: string
      }
      st_asewkt: { Args: { "": string }; Returns: string }
      st_asgeojson:
        | {
            Args: { geog: unknown; maxdecimaldigits?: number; options?: number }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; options?: number }
            Returns: string
          }
        | {
            Args: {
              geom_column?: string
              maxdecimaldigits?: number
              pretty_bool?: boolean
              r: Record<string, unknown>
            }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
      st_asgml:
        | {
            Args: {
              geog: unknown
              id?: string
              maxdecimaldigits?: number
              nprefix?: string
              options?: number
            }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; options?: number }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
        | {
            Args: {
              geog: unknown
              id?: string
              maxdecimaldigits?: number
              nprefix?: string
              options?: number
              version: number
            }
            Returns: string
          }
        | {
            Args: {
              geom: unknown
              id?: string
              maxdecimaldigits?: number
              nprefix?: string
              options?: number
              version: number
            }
            Returns: string
          }
      st_askml:
        | {
            Args: { geog: unknown; maxdecimaldigits?: number; nprefix?: string }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; nprefix?: string }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
      st_aslatlontext: {
        Args: { geom: unknown; tmpl?: string }
        Returns: string
      }
      st_asmarc21: { Args: { format?: string; geom: unknown }; Returns: string }
      st_asmvtgeom: {
        Args: {
          bounds: unknown
          buffer?: number
          clip_geom?: boolean
          extent?: number
          geom: unknown
        }
        Returns: unknown
      }
      st_assvg:
        | {
            Args: { geog: unknown; maxdecimaldigits?: number; rel?: number }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; rel?: number }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
      st_astext: { Args: { "": string }; Returns: string }
      st_astwkb:
        | {
            Args: {
              geom: unknown
              prec?: number
              prec_m?: number
              prec_z?: number
              with_boxes?: boolean
              with_sizes?: boolean
            }
            Returns: string
          }
        | {
            Args: {
              geom: unknown[]
              ids: number[]
              prec?: number
              prec_m?: number
              prec_z?: number
              with_boxes?: boolean
              with_sizes?: boolean
            }
            Returns: string
          }
      st_asx3d: {
        Args: { geom: unknown; maxdecimaldigits?: number; options?: number }
        Returns: string
      }
      st_azimuth:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: number }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number }
      st_boundingdiagonal: {
        Args: { fits?: boolean; geom: unknown }
        Returns: unknown
      }
      st_buffer:
        | {
            Args: { geom: unknown; options?: string; radius: number }
            Returns: unknown
          }
        | {
            Args: { geom: unknown; quadsegs: number; radius: number }
            Returns: unknown
          }
      st_centroid: { Args: { "": string }; Returns: unknown }
      st_clipbybox2d: {
        Args: { box: unknown; geom: unknown }
        Returns: unknown
      }
      st_closestpoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_collect: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown }
      st_concavehull: {
        Args: {
          param_allow_holes?: boolean
          param_geom: unknown
          param_pctconvex: number
        }
        Returns: unknown
      }
      st_contains: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_containsproperly: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_coorddim: { Args: { geometry: unknown }; Returns: number }
      st_coveredby:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_covers:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_crosses: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_curvetoline: {
        Args: { flags?: number; geom: unknown; tol?: number; toltype?: number }
        Returns: unknown
      }
      st_delaunaytriangles: {
        Args: { flags?: number; g1: unknown; tolerance?: number }
        Returns: unknown
      }
      st_difference: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number }
        Returns: unknown
      }
      st_disjoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_distance:
        | {
            Args: { geog1: unknown; geog2: unknown; use_spheroid?: boolean }
            Returns: number
          }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number }
      st_distancesphere:
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number }
        | {
            Args: { geom1: unknown; geom2: unknown; radius: number }
            Returns: number
          }
      st_distancespheroid: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_dwithin: {
        Args: {
          geog1: unknown
          geog2: unknown
          tolerance: number
          use_spheroid?: boolean
        }
        Returns: boolean
      }
      st_equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_expand:
        | { Args: { box: unknown; dx: number; dy: number }; Returns: unknown }
        | {
            Args: { box: unknown; dx: number; dy: number; dz?: number }
            Returns: unknown
          }
        | {
            Args: {
              dm?: number
              dx: number
              dy: number
              dz?: number
              geom: unknown
            }
            Returns: unknown
          }
      st_force3d: { Args: { geom: unknown; zvalue?: number }; Returns: unknown }
      st_force3dm: {
        Args: { geom: unknown; mvalue?: number }
        Returns: unknown
      }
      st_force3dz: {
        Args: { geom: unknown; zvalue?: number }
        Returns: unknown
      }
      st_force4d: {
        Args: { geom: unknown; mvalue?: number; zvalue?: number }
        Returns: unknown
      }
      st_generatepoints:
        | { Args: { area: unknown; npoints: number }; Returns: unknown }
        | {
            Args: { area: unknown; npoints: number; seed: number }
            Returns: unknown
          }
      st_geogfromtext: { Args: { "": string }; Returns: unknown }
      st_geographyfromtext: { Args: { "": string }; Returns: unknown }
      st_geohash:
        | { Args: { geog: unknown; maxchars?: number }; Returns: string }
        | { Args: { geom: unknown; maxchars?: number }; Returns: string }
      st_geomcollfromtext: { Args: { "": string }; Returns: unknown }
      st_geometricmedian: {
        Args: {
          fail_if_not_converged?: boolean
          g: unknown
          max_iter?: number
          tolerance?: number
        }
        Returns: unknown
      }
      st_geometryfromtext: { Args: { "": string }; Returns: unknown }
      st_geomfromewkt: { Args: { "": string }; Returns: unknown }
      st_geomfromgeojson:
        | { Args: { "": Json }; Returns: unknown }
        | { Args: { "": Json }; Returns: unknown }
        | { Args: { "": string }; Returns: unknown }
      st_geomfromgml: { Args: { "": string }; Returns: unknown }
      st_geomfromkml: { Args: { "": string }; Returns: unknown }
      st_geomfrommarc21: { Args: { marc21xml: string }; Returns: unknown }
      st_geomfromtext: { Args: { "": string }; Returns: unknown }
      st_gmltosql: { Args: { "": string }; Returns: unknown }
      st_hasarc: { Args: { geometry: unknown }; Returns: boolean }
      st_hausdorffdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_hexagon: {
        Args: { cell_i: number; cell_j: number; origin?: unknown; size: number }
        Returns: unknown
      }
      st_hexagongrid: {
        Args: { bounds: unknown; size: number }
        Returns: Record<string, unknown>[]
      }
      st_interpolatepoint: {
        Args: { line: unknown; point: unknown }
        Returns: number
      }
      st_intersection: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number }
        Returns: unknown
      }
      st_intersects:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_isvaliddetail: {
        Args: { flags?: number; geom: unknown }
        Returns: Database["public"]["CompositeTypes"]["valid_detail"]
        SetofOptions: {
          from: "*"
          to: "valid_detail"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      st_length:
        | { Args: { geog: unknown; use_spheroid?: boolean }; Returns: number }
        | { Args: { "": string }; Returns: number }
      st_letters: { Args: { font?: Json; letters: string }; Returns: unknown }
      st_linecrossingdirection: {
        Args: { line1: unknown; line2: unknown }
        Returns: number
      }
      st_linefromencodedpolyline: {
        Args: { nprecision?: number; txtin: string }
        Returns: unknown
      }
      st_linefromtext: { Args: { "": string }; Returns: unknown }
      st_linelocatepoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_linetocurve: { Args: { geometry: unknown }; Returns: unknown }
      st_locatealong: {
        Args: { geometry: unknown; leftrightoffset?: number; measure: number }
        Returns: unknown
      }
      st_locatebetween: {
        Args: {
          frommeasure: number
          geometry: unknown
          leftrightoffset?: number
          tomeasure: number
        }
        Returns: unknown
      }
      st_locatebetweenelevations: {
        Args: { fromelevation: number; geometry: unknown; toelevation: number }
        Returns: unknown
      }
      st_longestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_makebox2d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_makeline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_makevalid: {
        Args: { geom: unknown; params: string }
        Returns: unknown
      }
      st_maxdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_minimumboundingcircle: {
        Args: { inputgeom: unknown; segs_per_quarter?: number }
        Returns: unknown
      }
      st_mlinefromtext: { Args: { "": string }; Returns: unknown }
      st_mpointfromtext: { Args: { "": string }; Returns: unknown }
      st_mpolyfromtext: { Args: { "": string }; Returns: unknown }
      st_multilinestringfromtext: { Args: { "": string }; Returns: unknown }
      st_multipointfromtext: { Args: { "": string }; Returns: unknown }
      st_multipolygonfromtext: { Args: { "": string }; Returns: unknown }
      st_node: { Args: { g: unknown }; Returns: unknown }
      st_normalize: { Args: { geom: unknown }; Returns: unknown }
      st_offsetcurve: {
        Args: { distance: number; line: unknown; params?: string }
        Returns: unknown
      }
      st_orderingequals: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_overlaps: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_perimeter: {
        Args: { geog: unknown; use_spheroid?: boolean }
        Returns: number
      }
      st_pointfromtext: { Args: { "": string }; Returns: unknown }
      st_pointm: {
        Args: {
          mcoordinate: number
          srid?: number
          xcoordinate: number
          ycoordinate: number
        }
        Returns: unknown
      }
      st_pointz: {
        Args: {
          srid?: number
          xcoordinate: number
          ycoordinate: number
          zcoordinate: number
        }
        Returns: unknown
      }
      st_pointzm: {
        Args: {
          mcoordinate: number
          srid?: number
          xcoordinate: number
          ycoordinate: number
          zcoordinate: number
        }
        Returns: unknown
      }
      st_polyfromtext: { Args: { "": string }; Returns: unknown }
      st_polygonfromtext: { Args: { "": string }; Returns: unknown }
      st_project: {
        Args: { azimuth: number; distance: number; geog: unknown }
        Returns: unknown
      }
      st_quantizecoordinates: {
        Args: {
          g: unknown
          prec_m?: number
          prec_x: number
          prec_y?: number
          prec_z?: number
        }
        Returns: unknown
      }
      st_reduceprecision: {
        Args: { geom: unknown; gridsize: number }
        Returns: unknown
      }
      st_relate: { Args: { geom1: unknown; geom2: unknown }; Returns: string }
      st_removerepeatedpoints: {
        Args: { geom: unknown; tolerance?: number }
        Returns: unknown
      }
      st_segmentize: {
        Args: { geog: unknown; max_segment_length: number }
        Returns: unknown
      }
      st_setsrid:
        | { Args: { geog: unknown; srid: number }; Returns: unknown }
        | { Args: { geom: unknown; srid: number }; Returns: unknown }
      st_sharedpaths: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_shortestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_simplifypolygonhull: {
        Args: { geom: unknown; is_outer?: boolean; vertex_fraction: number }
        Returns: unknown
      }
      st_split: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown }
      st_square: {
        Args: { cell_i: number; cell_j: number; origin?: unknown; size: number }
        Returns: unknown
      }
      st_squaregrid: {
        Args: { bounds: unknown; size: number }
        Returns: Record<string, unknown>[]
      }
      st_srid:
        | { Args: { geog: unknown }; Returns: number }
        | { Args: { geom: unknown }; Returns: number }
      st_subdivide: {
        Args: { geom: unknown; gridsize?: number; maxvertices?: number }
        Returns: unknown[]
      }
      st_swapordinates: {
        Args: { geom: unknown; ords: unknown }
        Returns: unknown
      }
      st_symdifference: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number }
        Returns: unknown
      }
      st_symmetricdifference: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_tileenvelope: {
        Args: {
          bounds?: unknown
          margin?: number
          x: number
          y: number
          zoom: number
        }
        Returns: unknown
      }
      st_touches: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_transform:
        | {
            Args: { from_proj: string; geom: unknown; to_proj: string }
            Returns: unknown
          }
        | {
            Args: { from_proj: string; geom: unknown; to_srid: number }
            Returns: unknown
          }
        | { Args: { geom: unknown; to_proj: string }; Returns: unknown }
      st_triangulatepolygon: { Args: { g1: unknown }; Returns: unknown }
      st_union:
        | { Args: { geom1: unknown; geom2: unknown }; Returns: unknown }
        | {
            Args: { geom1: unknown; geom2: unknown; gridsize: number }
            Returns: unknown
          }
      st_voronoilines: {
        Args: { extend_to?: unknown; g1: unknown; tolerance?: number }
        Returns: unknown
      }
      st_voronoipolygons: {
        Args: { extend_to?: unknown; g1: unknown; tolerance?: number }
        Returns: unknown
      }
      st_within: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_wkbtosql: { Args: { wkb: string }; Returns: unknown }
      st_wkttosql: { Args: { "": string }; Returns: unknown }
      st_wrapx: {
        Args: { geom: unknown; move: number; wrap: number }
        Returns: unknown
      }
      start_conversation: {
        Args: {
          p_appointment?: string
          p_target: string
          p_target_type: string
        }
        Returns: string
      }
      tier_rank: { Args: { p_tier: string }; Returns: number }
      transport_sweep_health: {
        Args: never
        Returns: {
          cron_active: boolean
          failed_last_hour: number
          is_configured: boolean
          last_attempt_at: string
          last_error: string
          last_status_code: number
          ok_last_hour: number
        }[]
      }
      unaccent: { Args: { "": string }; Returns: string }
      unit_location_max_age_seconds: { Args: never; Returns: number }
      unit_location_ttl_seconds: { Args: never; Returns: number }
      unlockrows: { Args: { "": string }; Returns: number }
      updategeometrysrid: {
        Args: {
          catalogn_name: string
          column_name: string
          new_srid_in: number
          schema_name: string
          table_name: string
        }
        Returns: string
      }
      wallet_apply: {
        Args: {
          p_amount_kobo: number
          p_appointment?: string
          p_description?: string
          p_ref?: string
          p_type: string
          p_user: string
        }
        Returns: number
      }
      wallet_settle_topup: {
        Args: { p_confirmed_kobo: number; p_ref: string }
        Returns: string
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      geometry_dump: {
        path: number[] | null
        geom: unknown
      }
      valid_detail: {
        valid: boolean | null
        reason: string | null
        location: unknown
      }
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const

// â”€â”€ Convenience row types â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Named `TableRow` (not `Tables`) to avoid colliding with the generated
// `Tables<>` helper type above.

type TableRow<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row']

export type User               = TableRow<'users'>
export type Hospital           = TableRow<'hospitals'>
export type HospitalAdmin      = TableRow<'hospital_admins'>
export type Specialty          = TableRow<'specialties'>
export type Service            = TableRow<'services'>
export type Doctor             = TableRow<'doctors'>
export type TimeSlot           = TableRow<'time_slots'>
export type Appointment        = TableRow<'appointments'>
export type Payment            = TableRow<'payments'>
export type Review             = TableRow<'reviews'>
export type SubscriptionPlan   = TableRow<'subscription_plans'>
export type HospitalSubscription = TableRow<'hospital_subscriptions'>
export type HospitalClinic      = TableRow<'hospital_clinics'>
export type ClinicAdmin         = TableRow<'clinic_admins'>

export type Prescription       = TableRow<'prescriptions'>
export type TestOrder          = TableRow<'test_orders'>
export type LabResult          = TableRow<'lab_results'>
export type HospitalBed        = TableRow<'hospital_beds'>
export type UserDevice         = TableRow<'user_devices'>
