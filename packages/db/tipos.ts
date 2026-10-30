// Los tipos del esquema public, GENERADOS con el MCP de Supabase (generate_typescript_types) contra el proyecto
// CRM-DENTAL. No se editan a mano: después de cada migración se vuelven a generar (CLAUDE.md, invariante 5).
// pruebas/tipos.test.ts falla si una tabla, columna o función de public falta aquí.
// privado y clinico no aparecen porque la API no los expone.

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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      bitacora: {
        Row: {
          antes: Json | null
          campos: string[] | null
          despues: Json | null
          empresa_id: string
          en: string
          fila_id: string | null
          id: number
          operacion: string
          tabla: string
          usuario_id: string | null
        }
        Insert: {
          antes?: Json | null
          campos?: string[] | null
          despues?: Json | null
          empresa_id: string
          en?: string
          fila_id?: string | null
          id?: never
          operacion: string
          tabla: string
          usuario_id?: string | null
        }
        Update: {
          antes?: Json | null
          campos?: string[] | null
          despues?: Json | null
          empresa_id?: string
          en?: string
          fila_id?: string | null
          id?: never
          operacion?: string
          tabla?: string
          usuario_id?: string | null
        }
        Relationships: []
      }
      cambios_de_sucursal: {
        Row: {
          a_sucursal: string
          cita_id: string
          de_sucursal: string
          empresa_id: string
          en: string
          id: string
        }
        Insert: {
          a_sucursal: string
          cita_id: string
          de_sucursal: string
          empresa_id: string
          en?: string
          id?: string
        }
        Update: {
          a_sucursal?: string
          cita_id?: string
          de_sucursal?: string
          empresa_id?: string
          en?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cambios_de_sucursal_cita_id_fkey"
            columns: ["cita_id"]
            isOneToOne: false
            referencedRelation: "citas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cambios_de_sucursal_empresa_id_a_sucursal_fkey"
            columns: ["empresa_id", "a_sucursal"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["empresa_id", "id"]
          },
          {
            foreignKeyName: "cambios_de_sucursal_empresa_id_de_sucursal_fkey"
            columns: ["empresa_id", "de_sucursal"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["empresa_id", "id"]
          },
          {
            foreignKeyName: "cambios_de_sucursal_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      citas: {
        Row: {
          confirmacion: Database["public"]["Enums"]["confirmacion_cita"] | null
          confirmacion_en: string | null
          confirmacion_origen: Database["public"]["Enums"]["origen_cita"] | null
          creada_en: string
          creada_por: string | null
          doctor_id: string
          empresa_id: string
          estado: Database["public"]["Enums"]["estado_cita"]
          id: string
          inicio: string | null
          motivo_cancelacion: string | null
          origen: Database["public"]["Enums"]["origen_cita"]
          paciente_id: string
          rango: unknown
          recordatorio_en: string | null
          servicio_id: string | null
          sillon_id: string | null
          sucursal_id: string
          version: number
        }
        Insert: {
          confirmacion?: Database["public"]["Enums"]["confirmacion_cita"] | null
          confirmacion_en?: string | null
          confirmacion_origen?:
            | Database["public"]["Enums"]["origen_cita"]
            | null
          creada_en?: string
          creada_por?: string | null
          doctor_id: string
          empresa_id: string
          estado?: Database["public"]["Enums"]["estado_cita"]
          id?: string
          inicio?: string | null
          motivo_cancelacion?: string | null
          origen?: Database["public"]["Enums"]["origen_cita"]
          paciente_id: string
          rango: unknown
          recordatorio_en?: string | null
          servicio_id?: string | null
          sillon_id?: string | null
          sucursal_id: string
          version?: number
        }
        Update: {
          confirmacion?: Database["public"]["Enums"]["confirmacion_cita"] | null
          confirmacion_en?: string | null
          confirmacion_origen?:
            | Database["public"]["Enums"]["origen_cita"]
            | null
          creada_en?: string
          creada_por?: string | null
          doctor_id?: string
          empresa_id?: string
          estado?: Database["public"]["Enums"]["estado_cita"]
          id?: string
          inicio?: string | null
          motivo_cancelacion?: string | null
          origen?: Database["public"]["Enums"]["origen_cita"]
          paciente_id?: string
          rango?: unknown
          recordatorio_en?: string | null
          servicio_id?: string | null
          sillon_id?: string | null
          sucursal_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "citas_empresa_id_doctor_id_fkey"
            columns: ["empresa_id", "doctor_id"]
            isOneToOne: false
            referencedRelation: "doctores"
            referencedColumns: ["empresa_id", "id"]
          },
          {
            foreignKeyName: "citas_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "citas_empresa_id_paciente_id_fkey"
            columns: ["empresa_id", "paciente_id"]
            isOneToOne: false
            referencedRelation: "pacientes"
            referencedColumns: ["empresa_id", "id"]
          },
          {
            foreignKeyName: "citas_empresa_id_servicio_id_fkey"
            columns: ["empresa_id", "servicio_id"]
            isOneToOne: false
            referencedRelation: "servicios"
            referencedColumns: ["empresa_id", "id"]
          },
          {
            foreignKeyName: "citas_empresa_id_sucursal_id_fkey"
            columns: ["empresa_id", "sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["empresa_id", "id"]
          },
          {
            foreignKeyName: "citas_sucursal_id_sillon_id_fkey"
            columns: ["sucursal_id", "sillon_id"]
            isOneToOne: false
            referencedRelation: "sillones"
            referencedColumns: ["sucursal_id", "id"]
          },
        ]
      }
      consultas: {
        Row: {
          empresa_id: string
          en: string
          id: number
          paciente_id: string
          puesto: Database["public"]["Enums"]["puesto"]
          que: string
          usuario_id: string
        }
        Insert: {
          empresa_id: string
          en?: string
          id?: never
          paciente_id: string
          puesto: Database["public"]["Enums"]["puesto"]
          que: string
          usuario_id: string
        }
        Update: {
          empresa_id?: string
          en?: string
          id?: never
          paciente_id?: string
          puesto?: Database["public"]["Enums"]["puesto"]
          que?: string
          usuario_id?: string
        }
        Relationships: []
      }
      cortes: {
        Row: {
          abierto_en: string
          cancelados: number | null
          cerrado_en: string | null
          cerrado_por: string | null
          cerro: string | null
          cobros: number | null
          diferencia: number | null
          efectivo: number | null
          efectivo_contado: number | null
          empresa_id: string
          id: string
          nota: string | null
          sucursal_id: string
          tarjeta: number | null
          transferencia: number | null
        }
        Insert: {
          abierto_en?: string
          cancelados?: number | null
          cerrado_en?: string | null
          cerrado_por?: string | null
          cerro?: string | null
          cobros?: number | null
          diferencia?: number | null
          efectivo?: number | null
          efectivo_contado?: number | null
          empresa_id: string
          id?: string
          nota?: string | null
          sucursal_id: string
          tarjeta?: number | null
          transferencia?: number | null
        }
        Update: {
          abierto_en?: string
          cancelados?: number | null
          cerrado_en?: string | null
          cerrado_por?: string | null
          cerro?: string | null
          cobros?: number | null
          diferencia?: number | null
          efectivo?: number | null
          efectivo_contado?: number | null
          empresa_id?: string
          id?: string
          nota?: string | null
          sucursal_id?: string
          tarjeta?: number | null
          transferencia?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "cortes_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cortes_empresa_id_sucursal_id_fkey"
            columns: ["empresa_id", "sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["empresa_id", "id"]
          },
        ]
      }
      dias_abiertos: {
        Row: {
          abre: string
          cierra: string
          creado_en: string
          doctor_id: string
          empresa_id: string
          fecha: string
          id: string
          motivo: string | null
          sucursal_id: string
        }
        Insert: {
          abre: string
          cierra: string
          creado_en?: string
          doctor_id: string
          empresa_id: string
          fecha: string
          id?: string
          motivo?: string | null
          sucursal_id: string
        }
        Update: {
          abre?: string
          cierra?: string
          creado_en?: string
          doctor_id?: string
          empresa_id?: string
          fecha?: string
          id?: string
          motivo?: string | null
          sucursal_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dias_abiertos_empresa_id_doctor_id_fkey"
            columns: ["empresa_id", "doctor_id"]
            isOneToOne: false
            referencedRelation: "doctores"
            referencedColumns: ["empresa_id", "id"]
          },
          {
            foreignKeyName: "dias_abiertos_empresa_id_sucursal_id_fkey"
            columns: ["empresa_id", "sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["empresa_id", "id"]
          },
        ]
      }
      dias_cerrados: {
        Row: {
          creado_en: string
          desde: string
          doctor_id: string | null
          empresa_id: string
          hasta: string
          id: string
          motivo: string | null
          sucursal_id: string
        }
        Insert: {
          creado_en?: string
          desde: string
          doctor_id?: string | null
          empresa_id: string
          hasta: string
          id?: string
          motivo?: string | null
          sucursal_id: string
        }
        Update: {
          creado_en?: string
          desde?: string
          doctor_id?: string | null
          empresa_id?: string
          hasta?: string
          id?: string
          motivo?: string | null
          sucursal_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dias_cerrados_empresa_id_doctor_id_fkey"
            columns: ["empresa_id", "doctor_id"]
            isOneToOne: false
            referencedRelation: "doctores"
            referencedColumns: ["empresa_id", "id"]
          },
          {
            foreignKeyName: "dias_cerrados_empresa_id_sucursal_id_fkey"
            columns: ["empresa_id", "sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["empresa_id", "id"]
          },
        ]
      }
      doctores: {
        Row: {
          activo: boolean
          cedula: string | null
          creado_en: string
          empresa_id: string
          especialidad: string | null
          id: string
          nombre: string
          usuario_id: string | null
        }
        Insert: {
          activo?: boolean
          cedula?: string | null
          creado_en?: string
          empresa_id: string
          especialidad?: string | null
          id?: string
          nombre: string
          usuario_id?: string | null
        }
        Update: {
          activo?: boolean
          cedula?: string | null
          creado_en?: string
          empresa_id?: string
          especialidad?: string | null
          id?: string
          nombre?: string
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "doctores_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "doctores_empresa_id_usuario_id_fkey"
            columns: ["empresa_id", "usuario_id"]
            isOneToOne: true
            referencedRelation: "miembros"
            referencedColumns: ["empresa_id", "usuario_id"]
          },
        ]
      }
      empresas: {
        Row: {
          aviso_de_privacidad: string | null
          creada_en: string
          demostracion: boolean
          id: string
          nombre: string
        }
        Insert: {
          aviso_de_privacidad?: string | null
          creada_en?: string
          demostracion?: boolean
          id?: string
          nombre: string
        }
        Update: {
          aviso_de_privacidad?: string | null
          creada_en?: string
          demostracion?: boolean
          id?: string
          nombre?: string
        }
        Relationships: []
      }
      horarios_doctor: {
        Row: {
          abre: string
          cierra: string
          dia: number
          doctor_id: string
          empresa_id: string
          id: string
          sucursal_id: string
        }
        Insert: {
          abre: string
          cierra: string
          dia: number
          doctor_id: string
          empresa_id: string
          id?: string
          sucursal_id: string
        }
        Update: {
          abre?: string
          cierra?: string
          dia?: number
          doctor_id?: string
          empresa_id?: string
          id?: string
          sucursal_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "horarios_doctor_empresa_id_doctor_id_fkey"
            columns: ["empresa_id", "doctor_id"]
            isOneToOne: false
            referencedRelation: "doctores"
            referencedColumns: ["empresa_id", "id"]
          },
          {
            foreignKeyName: "horarios_doctor_empresa_id_sucursal_id_fkey"
            columns: ["empresa_id", "sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["empresa_id", "id"]
          },
        ]
      }
      llaves_asistente: {
        Row: {
          creada_en: string
          empresa_id: string
          hash: string
          id: string
          prefijo: string
          revocada_en: string | null
          revocada_por: string | null
          usuario_id: string
        }
        Insert: {
          creada_en?: string
          empresa_id: string
          hash: string
          id: string
          prefijo: string
          revocada_en?: string | null
          revocada_por?: string | null
          usuario_id: string
        }
        Update: {
          creada_en?: string
          empresa_id?: string
          hash?: string
          id?: string
          prefijo?: string
          revocada_en?: string | null
          revocada_por?: string | null
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "llaves_asistente_empresa_id_usuario_id_fkey"
            columns: ["empresa_id", "usuario_id"]
            isOneToOne: true
            referencedRelation: "miembros"
            referencedColumns: ["empresa_id", "usuario_id"]
          },
        ]
      }
      miembro_sucursales: {
        Row: {
          creado_en: string
          empresa_id: string
          sucursal_id: string
          usuario_id: string
        }
        Insert: {
          creado_en?: string
          empresa_id: string
          sucursal_id: string
          usuario_id: string
        }
        Update: {
          creado_en?: string
          empresa_id?: string
          sucursal_id?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "miembro_sucursales_empresa_id_sucursal_id_fkey"
            columns: ["empresa_id", "sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["empresa_id", "id"]
          },
          {
            foreignKeyName: "miembro_sucursales_empresa_id_usuario_id_fkey"
            columns: ["empresa_id", "usuario_id"]
            isOneToOne: false
            referencedRelation: "miembros"
            referencedColumns: ["empresa_id", "usuario_id"]
          },
        ]
      }
      miembros: {
        Row: {
          activo: boolean
          creado_en: string
          empresa_id: string
          nombre: string | null
          puesto: Database["public"]["Enums"]["puesto"]
          usuario_id: string
        }
        Insert: {
          activo?: boolean
          creado_en?: string
          empresa_id: string
          nombre?: string | null
          puesto: Database["public"]["Enums"]["puesto"]
          usuario_id: string
        }
        Update: {
          activo?: boolean
          creado_en?: string
          empresa_id?: string
          nombre?: string | null
          puesto?: Database["public"]["Enums"]["puesto"]
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "miembros_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      pacientes: {
        Row: {
          activo: boolean
          correo: string | null
          creado_en: string
          creado_por: string | null
          curp: string | null
          empresa_id: string
          fecha_nacimiento: string | null
          id: string
          nombre: string
          nombre_busqueda: string | null
          pre_registro: boolean
          telefono: string | null
        }
        Insert: {
          activo?: boolean
          correo?: string | null
          creado_en?: string
          creado_por?: string | null
          curp?: string | null
          empresa_id: string
          fecha_nacimiento?: string | null
          id?: string
          nombre: string
          nombre_busqueda?: string | null
          pre_registro?: boolean
          telefono?: string | null
        }
        Update: {
          activo?: boolean
          correo?: string | null
          creado_en?: string
          creado_por?: string | null
          curp?: string | null
          empresa_id?: string
          fecha_nacimiento?: string | null
          id?: string
          nombre?: string
          nombre_busqueda?: string | null
          pre_registro?: boolean
          telefono?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pacientes_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      pagos: {
        Row: {
          cancelado_en: string | null
          cancelado_por: string | null
          cancelo: string | null
          corte_id: string
          empresa_id: string
          folio: number
          id: string
          metodo: Database["public"]["Enums"]["metodo_pago"]
          monto: number
          motivo_cancelacion: string | null
          paciente_id: string
          presupuesto_id: string | null
          recibido_en: string
          recibido_por: string | null
          recibio: string
          referencia: string | null
          sucursal_id: string
        }
        Insert: {
          cancelado_en?: string | null
          cancelado_por?: string | null
          cancelo?: string | null
          corte_id: string
          empresa_id: string
          folio: number
          id?: string
          metodo: Database["public"]["Enums"]["metodo_pago"]
          monto: number
          motivo_cancelacion?: string | null
          paciente_id: string
          presupuesto_id?: string | null
          recibido_en?: string
          recibido_por?: string | null
          recibio: string
          referencia?: string | null
          sucursal_id: string
        }
        Update: {
          cancelado_en?: string | null
          cancelado_por?: string | null
          cancelo?: string | null
          corte_id?: string
          empresa_id?: string
          folio?: number
          id?: string
          metodo?: Database["public"]["Enums"]["metodo_pago"]
          monto?: number
          motivo_cancelacion?: string | null
          paciente_id?: string
          presupuesto_id?: string | null
          recibido_en?: string
          recibido_por?: string | null
          recibio?: string
          referencia?: string | null
          sucursal_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pagos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_empresa_id_paciente_id_fkey"
            columns: ["empresa_id", "paciente_id"]
            isOneToOne: false
            referencedRelation: "pacientes"
            referencedColumns: ["empresa_id", "id"]
          },
          {
            foreignKeyName: "pagos_empresa_id_sucursal_id_fkey"
            columns: ["empresa_id", "sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["empresa_id", "id"]
          },
          {
            foreignKeyName: "pagos_paciente_id_presupuesto_id_fkey"
            columns: ["paciente_id", "presupuesto_id"]
            isOneToOne: false
            referencedRelation: "presupuestos"
            referencedColumns: ["paciente_id", "id"]
          },
          {
            foreignKeyName: "pagos_sucursal_id_corte_id_fkey"
            columns: ["sucursal_id", "corte_id"]
            isOneToOne: false
            referencedRelation: "cortes"
            referencedColumns: ["sucursal_id", "id"]
          },
        ]
      }
      partidas: {
        Row: {
          descuento: number
          empresa_id: string
          id: string
          orden: number
          pieza: number | null
          precio: number
          presupuesto_id: string
          servicio: string
          servicio_id: string
        }
        Insert: {
          descuento?: number
          empresa_id: string
          id?: string
          orden: number
          pieza?: number | null
          precio: number
          presupuesto_id: string
          servicio: string
          servicio_id: string
        }
        Update: {
          descuento?: number
          empresa_id?: string
          id?: string
          orden?: number
          pieza?: number | null
          precio?: number
          presupuesto_id?: string
          servicio?: string
          servicio_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "partidas_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partidas_empresa_id_presupuesto_id_fkey"
            columns: ["empresa_id", "presupuesto_id"]
            isOneToOne: false
            referencedRelation: "presupuestos"
            referencedColumns: ["empresa_id", "id"]
          },
          {
            foreignKeyName: "partidas_empresa_id_servicio_id_fkey"
            columns: ["empresa_id", "servicio_id"]
            isOneToOne: false
            referencedRelation: "servicios"
            referencedColumns: ["empresa_id", "id"]
          },
        ]
      }
      presupuesto_firmas: {
        Row: {
          empresa_id: string
          firmada_en: string
          huella: string | null
          nombre: string
          paciente_id: string
          parentesco: string | null
          png: string
          presupuesto_id: string
          quien: string
          recogida_por: string | null
        }
        Insert: {
          empresa_id: string
          firmada_en?: string
          huella?: string | null
          nombre: string
          paciente_id: string
          parentesco?: string | null
          png: string
          presupuesto_id: string
          quien: string
          recogida_por?: string | null
        }
        Update: {
          empresa_id?: string
          firmada_en?: string
          huella?: string | null
          nombre?: string
          paciente_id?: string
          parentesco?: string | null
          png?: string
          presupuesto_id?: string
          quien?: string
          recogida_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "presupuesto_firmas_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "presupuesto_firmas_empresa_id_presupuesto_id_fkey"
            columns: ["empresa_id", "presupuesto_id"]
            isOneToOne: false
            referencedRelation: "presupuestos"
            referencedColumns: ["empresa_id", "id"]
          },
          {
            foreignKeyName: "presupuesto_firmas_paciente_id_presupuesto_id_fkey"
            columns: ["paciente_id", "presupuesto_id"]
            isOneToOne: false
            referencedRelation: "presupuestos"
            referencedColumns: ["paciente_id", "id"]
          },
        ]
      }
      presupuestos: {
        Row: {
          aceptado_en: string | null
          aceptado_por: string | null
          cancelado_en: string | null
          cancelado_por: string | null
          creado_en: string
          creado_por: string | null
          doctor_id: string | null
          empresa_id: string
          estado: Database["public"]["Enums"]["estado_presupuesto"]
          id: string
          motivo_cancelacion: string | null
          nota: string | null
          paciente_id: string
          sucursal_id: string
          version: number
        }
        Insert: {
          aceptado_en?: string | null
          aceptado_por?: string | null
          cancelado_en?: string | null
          cancelado_por?: string | null
          creado_en?: string
          creado_por?: string | null
          doctor_id?: string | null
          empresa_id: string
          estado?: Database["public"]["Enums"]["estado_presupuesto"]
          id?: string
          motivo_cancelacion?: string | null
          nota?: string | null
          paciente_id: string
          sucursal_id: string
          version?: number
        }
        Update: {
          aceptado_en?: string | null
          aceptado_por?: string | null
          cancelado_en?: string | null
          cancelado_por?: string | null
          creado_en?: string
          creado_por?: string | null
          doctor_id?: string | null
          empresa_id?: string
          estado?: Database["public"]["Enums"]["estado_presupuesto"]
          id?: string
          motivo_cancelacion?: string | null
          nota?: string | null
          paciente_id?: string
          sucursal_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "presupuestos_empresa_id_doctor_id_fkey"
            columns: ["empresa_id", "doctor_id"]
            isOneToOne: false
            referencedRelation: "doctores"
            referencedColumns: ["empresa_id", "id"]
          },
          {
            foreignKeyName: "presupuestos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "presupuestos_empresa_id_paciente_id_fkey"
            columns: ["empresa_id", "paciente_id"]
            isOneToOne: false
            referencedRelation: "pacientes"
            referencedColumns: ["empresa_id", "id"]
          },
          {
            foreignKeyName: "presupuestos_empresa_id_sucursal_id_fkey"
            columns: ["empresa_id", "sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["empresa_id", "id"]
          },
        ]
      }
      restablecimientos: {
        Row: {
          empresa_id: string
          en: string
          hecho_por: string | null
          id: string
          que: string
          usuario_id: string
        }
        Insert: {
          empresa_id: string
          en?: string
          hecho_por?: string | null
          id?: string
          que: string
          usuario_id: string
        }
        Update: {
          empresa_id?: string
          en?: string
          hecho_por?: string | null
          id?: string
          que?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "restablecimientos_empresa_id_usuario_id_fkey"
            columns: ["empresa_id", "usuario_id"]
            isOneToOne: false
            referencedRelation: "miembros"
            referencedColumns: ["empresa_id", "usuario_id"]
          },
        ]
      }
      servicios: {
        Row: {
          activo: boolean
          creado_en: string
          duracion_min: number
          empresa_id: string
          id: string
          nombre: string
          precio: number
        }
        Insert: {
          activo?: boolean
          creado_en?: string
          duracion_min: number
          empresa_id: string
          id?: string
          nombre: string
          precio: number
        }
        Update: {
          activo?: boolean
          creado_en?: string
          duracion_min?: number
          empresa_id?: string
          id?: string
          nombre?: string
          precio?: number
        }
        Relationships: [
          {
            foreignKeyName: "servicios_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      sillones: {
        Row: {
          activo: boolean
          creado_en: string
          empresa_id: string
          id: string
          nombre: string
          sucursal_id: string
        }
        Insert: {
          activo?: boolean
          creado_en?: string
          empresa_id: string
          id?: string
          nombre: string
          sucursal_id: string
        }
        Update: {
          activo?: boolean
          creado_en?: string
          empresa_id?: string
          id?: string
          nombre?: string
          sucursal_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sillones_empresa_id_sucursal_id_fkey"
            columns: ["empresa_id", "sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["empresa_id", "id"]
          },
        ]
      }
      sucursales: {
        Row: {
          creada_en: string
          domicilio: string | null
          empresa_id: string
          id: string
          nombre: string
          zona_horaria: string
        }
        Insert: {
          creada_en?: string
          domicilio?: string | null
          empresa_id: string
          id?: string
          nombre: string
          zona_horaria?: string
        }
        Update: {
          creada_en?: string
          domicilio?: string | null
          empresa_id?: string
          id?: string
          nombre?: string
          zona_horaria?: string
        }
        Relationships: [
          {
            foreignKeyName: "sucursales_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      aceptar_presupuesto: {
        Args: { p_firma: Json; p_presupuesto: string; p_version: number }
        Returns: string
      }
      agendar_cita: {
        Args: {
          p_doctor: string
          p_fin: string
          p_fuera_de_horario?: boolean
          p_inicio: string
          p_paciente: string
          p_servicio: string
          p_sillon: string
          p_sucursal: string
        }
        Returns: {
          choque_id: string
          choque_por: string
          cita_id: string
          resultado: string
          version: number
        }[]
      }
      alta_de_personal: {
        Args: {
          p_doctor?: string
          p_empresa: string
          p_nombre: string
          p_puesto: Database["public"]["Enums"]["puesto"]
          p_sucursales: string[]
          p_usuario: string
        }
        Returns: undefined
      }
      anotar_odontograma: {
        Args: { p_marcas: Json; p_paciente: string; p_sucursal: string }
        Returns: {
          accion: string
          cara: string
          estado: string
          hallazgo: string
          id: string
          orden: number
          pieza: number
          registrado_en: string
        }[]
      }
      buscar_pacientes: {
        Args: { p_cuantos?: number; p_empresa: string; p_texto: string }
        Returns: {
          activo: boolean
          correo: string | null
          creado_en: string
          creado_por: string | null
          curp: string | null
          empresa_id: string
          fecha_nacimiento: string | null
          id: string
          nombre: string
          nombre_busqueda: string | null
          pre_registro: boolean
          telefono: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "pacientes"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      cambiar_estado_cita: {
        Args: {
          p_cita: string
          p_estado: Database["public"]["Enums"]["estado_cita"]
          p_motivo?: string
          p_version: number
        }
        Returns: {
          choque_id: string
          choque_por: string
          cita_id: string
          resultado: string
          version: number
        }[]
      }
      cancelar_pago: {
        Args: { p_motivo: string; p_pago: string }
        Returns: string
      }
      cancelar_presupuesto: {
        Args: { p_motivo?: string; p_presupuesto: string }
        Returns: string
      }
      catalogo_del_esquema: {
        Args: never
        Returns: {
          categoria: string
          clave: string
          definicion: string
        }[]
      }
      cerrar_corte: {
        Args: {
          p_efectivo_contado: string
          p_nota?: string
          p_sucursal: string
        }
        Returns: {
          cancelados: number
          cerrado_en: string
          cobros: number
          corte_id: string
          diferencia: number
          efectivo: number
          efectivo_contado: number
          tarjeta: number
          transferencia: number
        }[]
      }
      cerrar_nota: { Args: { p_firma?: Json; p_nota: string }; Returns: string }
      citas_del_telefono: {
        Args: { p_empresa: string; p_telefono: string }
        Returns: {
          cita_id: string
          fin: string
          inicio: string
          servicio: string
          version: number
        }[]
      }
      citas_por_recordar: {
        Args: { p_empresa: string }
        Returns: {
          cita_id: string
          fin: string
          inicio: string
          nombre: string
          telefono: string
          version: number
        }[]
      }
      confirmar_cita: {
        Args: {
          p_cita: string
          p_respuesta: Database["public"]["Enums"]["confirmacion_cita"]
          p_version: number
        }
        Returns: {
          cita_id: string
          resultado: string
          version: number
        }[]
      }
      descartar_nota: { Args: { p_nota: string }; Returns: undefined }
      editar_nota: {
        Args: { p_datos?: Json; p_nota: string; p_texto: string }
        Returns: undefined
      }
      escribir_nota: {
        Args: {
          p_adenda_de?: string
          p_datos?: Json
          p_paciente: string
          p_sucursal: string
          p_texto: string
        }
        Returns: string
      }
      firmar_consentimiento: {
        Args: {
          p_contenido: Json
          p_firmas: Json
          p_paciente: string
          p_sucursal: string
          p_tratamiento: string
        }
        Returns: string
      }
      guardar_historia: {
        Args: {
          p_datos: Json
          p_paciente: string
          p_seccion: string
          p_version_vista: number
        }
        Returns: number
      }
      guardar_presupuesto: {
        Args: {
          p_nota?: string
          p_paciente: string
          p_partidas: Json
          p_presupuesto: string
          p_sucursal: string
          p_version?: number
        }
        Returns: {
          presupuesto_id: string
          version: number
        }[]
      }
      huellas_de_las_firmas: {
        Args: never
        Returns: {
          archivo: string
          huella: string
        }[]
      }
      leer_consentimientos: {
        Args: { p_paciente: string }
        Returns: {
          autor_id: string
          contenido: Json
          doctor_id: string
          firmado_en: string
          firmas: Json
          id: string
          identificado_en: string
          sucursal_id: string
          tratamiento: string
        }[]
      }
      leer_historia: {
        Args: { p_hasta?: string; p_paciente: string }
        Returns: {
          datos: Json
          escrita_en: string
          escrita_por: string
          seccion: string
          version: number
        }[]
      }
      leer_notas: {
        Args: { p_paciente: string }
        Returns: {
          adenda_de: string
          autor_id: string
          cerrada_en: string
          creada_en: string
          datos: Json
          doctor_id: string
          estado: string
          firmas: Json
          id: string
          identificado_en: string
          sucursal_id: string
          texto: string
        }[]
      }
      leer_odontograma: {
        Args: { p_hasta?: string; p_paciente: string }
        Returns: {
          accion: string
          autor_id: string
          cara: string
          doctor_id: string
          estado: string
          hallazgo: string
          id: string
          orden: number
          pieza: number
          registrado_en: string
          sucursal_id: string
        }[]
      }
      mover_cita: {
        Args: {
          p_cita: string
          p_doctor: string
          p_fin: string
          p_fuera_de_horario?: boolean
          p_inicio: string
          p_sillon: string
          p_sucursal?: string
          p_version: number
        }
        Returns: {
          choque_id: string
          choque_por: string
          cita_id: string
          resultado: string
          version: number
        }[]
      }
      paciente_del_asistente: {
        Args: { p_empresa: string; p_nombre: string; p_telefono: string }
        Returns: string
      }
      pacientes_de_la_bitacora: {
        Args: { p_empresa: string; p_filas: string[] }
        Returns: {
          fila_id: string
          paciente_id: string
        }[]
      }
      posibles_duplicados: {
        Args: { p_candidatos: Json; p_empresa: string; p_excepto?: string }
        Returns: {
          mismo_nombre: boolean
          n: number
          nombre: string
          paciente_id: string
          por: string
        }[]
      }
      recordatorio_de_cita: {
        Args: { p_apartar: boolean; p_cita: string; p_version: number }
        Returns: string
      }
      registrar_pago: {
        Args: {
          p_metodo: Database["public"]["Enums"]["metodo_pago"]
          p_monto: string
          p_paciente: string
          p_presupuesto?: string
          p_referencia?: string
          p_sucursal: string
        }
        Returns: {
          corte_id: string
          folio: number
          pago_id: string
          recibido_en: string
        }[]
      }
      reiniciar_la_demostracion: { Args: never; Returns: string }
      saldo_del_paciente: {
        Args: { p_paciente: string }
        Returns: {
          aceptado: number
          pagado: number
          saldo: number
        }[]
      }
      tablero_dinero: {
        Args: {
          p_desde: string
          p_empresa: string
          p_hasta: string
          p_sucursal?: string
        }
        Returns: {
          cobrado: number
          cobros: number
          por_cobrar: number
        }[]
      }
      tablero_ocupacion: {
        Args: {
          p_desde: string
          p_empresa: string
          p_hasta: string
          p_sucursal?: string
        }
        Returns: {
          id: string
          minutos_disponibles: number
          minutos_ocupados: number
          nombre: string
          sucursal_id: string
          tipo: string
        }[]
      }
      tablero_semanas: {
        Args: {
          p_empresa: string
          p_lunes: string
          p_semanas?: number
          p_sucursal?: string
        }
        Returns: {
          atendidas: number
          canceladas: number
          citas: number
          no_llego: number
          pacientes_nuevos: number
          por_doctor: number
          por_recepcion: number
          por_whatsapp: number
          semana: string
        }[]
      }
      totales_de_presupuestos: {
        Args: { p_paciente: string }
        Returns: {
          descuento: number
          pagado: number
          presupuesto_id: string
          subtotal: number
          total: number
        }[]
      }
      totales_del_corte: {
        Args: { p_corte: string }
        Returns: {
          cancelados: number
          cobros: number
          efectivo: number
          tarjeta: number
          transferencia: number
        }[]
      }
    }
    Enums: {
      confirmacion_cita: "confirmada" | "no_puede"
      estado_cita:
        | "agendada"
        | "en_sillon"
        | "atendida"
        | "no_llego"
        | "cancelada"
      estado_presupuesto: "propuesto" | "aceptado" | "cancelado"
      metodo_pago: "efectivo" | "tarjeta" | "transferencia"
      origen_cita: "recepcion" | "doctor" | "whatsapp"
      puesto: "dueno" | "doctor" | "recepcion" | "asistente"
    }
    CompositeTypes: {
      [_ in never]: never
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
    Enums: {
      confirmacion_cita: ["confirmada", "no_puede"],
      estado_cita: [
        "agendada",
        "en_sillon",
        "atendida",
        "no_llego",
        "cancelada",
      ],
      estado_presupuesto: ["propuesto", "aceptado", "cancelado"],
      metodo_pago: ["efectivo", "tarjeta", "transferencia"],
      origen_cita: ["recepcion", "doctor", "whatsapp"],
      puesto: ["dueno", "doctor", "recepcion", "asistente"],
    },
  },
} as const
