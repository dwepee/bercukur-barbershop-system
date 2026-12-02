package models

import (
	"time"

	"github.com/google/uuid"
)

type User struct {
	ID           uuid.UUID `gorm:"type:uuid;default:gen_random_uuid();primaryKey" json:"id"`
	FullName     string    `gorm:"type:varchar(100);not null" json:"full_name"`
	Email        string    `gorm:"type:varchar(120);uniqueIndex;not null" json:"email"`
	Phone        string    `gorm:"type:varchar(20);uniqueIndex;not null" json:"phone"`
	PasswordHash string    `gorm:"type:text;not null" json:"-"`
	Role         string    `gorm:"type:varchar(20);not null" json:"role"` // owner | admin | barber
	IsActive     bool      `gorm:"not null;default:true" json:"is_active"`
	Barber       *Barber   `gorm:"foreignKey:UserID" json:"barber,omitempty"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

type Barber struct {
	ID         uuid.UUID `gorm:"type:uuid;default:gen_random_uuid();primaryKey" json:"id"`
	UserID     uuid.UUID `gorm:"type:uuid;uniqueIndex;not null" json:"user_id"`
	User       User      `gorm:"foreignKey:UserID;constraint:OnDelete:CASCADE" json:"user"`
	Specialty  string    `gorm:"type:varchar(150)" json:"specialty"`
	Bio        string    `gorm:"type:text" json:"bio"`
	PhotoURL   string    `gorm:"type:text" json:"photo_url"`
	Status     string    `gorm:"type:varchar(20);not null;default:'ready'" json:"status"` // ready | busy | off
	StatusNote string    `gorm:"type:varchar(255)" json:"status_note"`
	CreatedAt  time.Time `json:"created_at"`
	UpdatedAt  time.Time `json:"updated_at"`
}

type Service struct {
	ID          uuid.UUID `gorm:"type:uuid;default:gen_random_uuid();primaryKey" json:"id"`
	Name        string    `gorm:"type:varchar(100);not null" json:"name"`
	Description string    `gorm:"type:text" json:"description"`
	Price       float64   `gorm:"type:numeric(12,2);not null" json:"price"`
	IsActive    bool      `gorm:"not null;default:true" json:"is_active"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

type Booking struct {
	ID                   uuid.UUID  `gorm:"type:uuid;default:gen_random_uuid();primaryKey" json:"id"`
	BookingCode          string     `gorm:"type:varchar(20);uniqueIndex;not null" json:"booking_code"`
	CustomerName         string     `gorm:"type:varchar(100);not null" json:"customer_name"`
	CustomerPhone        string     `gorm:"type:varchar(20);not null" json:"customer_phone"`
	CustomerNotes        string     `gorm:"type:text" json:"customer_notes"`
	BarberID             uuid.UUID  `gorm:"type:uuid;not null" json:"barber_id"`
	Barber               Barber     `gorm:"foreignKey:BarberID" json:"barber"`
	ServiceID            uuid.UUID  `gorm:"type:uuid;not null" json:"service_id"`
	Service              Service    `gorm:"foreignKey:ServiceID" json:"service"`
	BookingDate          string     `gorm:"type:date;not null" json:"booking_date"`
	BookingTime          string     `gorm:"type:varchar(10);not null" json:"booking_time"`
	ServicePriceSnapshot float64    `gorm:"type:numeric(12,2);not null" json:"service_price_snapshot"`
	DPAmount             float64    `gorm:"type:numeric(12,2);not null" json:"dp_amount"`
	RemainingAmount      float64    `gorm:"type:numeric(12,2);not null" json:"remaining_amount"`
	DPProofURL           string     `gorm:"type:text" json:"dp_proof_url"`
	DPUploadedAt         *time.Time `json:"dp_uploaded_at"`
	DPDeadlineAt         *time.Time `json:"dp_deadline_at"`
	Status               string     `gorm:"type:varchar(25);not null;default:'pending_approval'" json:"status"`
	RejectionReason      string     `gorm:"type:text" json:"rejection_reason"`
	ApprovedBy           *uuid.UUID `gorm:"type:uuid" json:"approved_by"`
	VerifiedBy           *uuid.UUID `gorm:"type:uuid" json:"verified_by"`
	CreatedAt            time.Time  `json:"created_at"`
	UpdatedAt            time.Time  `json:"updated_at"`
}

type BarberEarning struct {
	ID            uuid.UUID `gorm:"type:uuid;default:gen_random_uuid();primaryKey" json:"id"`
	BookingID     uuid.UUID `gorm:"type:uuid;uniqueIndex;not null" json:"booking_id"`
	Booking       Booking   `gorm:"foreignKey:BookingID" json:"booking"`
	BarberID      uuid.UUID `gorm:"type:uuid;not null" json:"barber_id"`
	ServiceAmount float64   `gorm:"type:numeric(12,2);not null" json:"service_amount"`
	BarberIncome  float64   `gorm:"type:numeric(12,2);not null" json:"barber_income"`
	CompletedAt   time.Time `gorm:"not null;default:now()" json:"completed_at"`
}

type OwnerFinanceAuth struct {
	ID           uuid.UUID `gorm:"type:uuid;default:gen_random_uuid();primaryKey" json:"id"`
	UserID       uuid.UUID `gorm:"type:uuid;uniqueIndex;not null" json:"user_id"`
	PasswordHash string    `gorm:"type:text;not null" json:"-"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`

	User User `gorm:"foreignKey:UserID" json:"user,omitempty"`
}

type ManualCommission struct {
	ID          uuid.UUID  `gorm:"type:uuid;default:gen_random_uuid();primaryKey" json:"id"`
	StaffUserID uuid.UUID  `gorm:"type:uuid;index;not null" json:"staff_user_id"`
	BarberID    *uuid.UUID `gorm:"type:uuid;index" json:"barber_id,omitempty"`
	StaffRole   string     `gorm:"type:varchar(20);not null" json:"staff_role"` // barber | admin
	Amount      float64    `gorm:"type:numeric(12,2);not null" json:"amount"`
	Notes       string     `gorm:"type:text;not null" json:"notes"`
	CreatedBy   uuid.UUID  `gorm:"type:uuid;not null" json:"created_by"`
	CreatedAt   time.Time  `json:"created_at"`

	StaffUser User    `gorm:"foreignKey:StaffUserID" json:"staff_user,omitempty"`
	Barber    *Barber `gorm:"foreignKey:BarberID" json:"barber,omitempty"`
	Creator   User    `gorm:"foreignKey:CreatedBy" json:"creator,omitempty"`
}

type OperationalExpense struct {
	ID          uuid.UUID `gorm:"type:uuid;default:gen_random_uuid();primaryKey" json:"id"`
	Category    string    `gorm:"type:varchar(50);index;not null" json:"category"`
	Title       string    `gorm:"type:varchar(150);not null" json:"title"`
	Amount      float64   `gorm:"type:numeric(12,2);not null" json:"amount"`
	ExpenseDate time.Time `gorm:"type:date;index;not null" json:"expense_date"`
	Notes       string    `gorm:"type:text" json:"notes"`
	CreatedBy   uuid.UUID `gorm:"type:uuid;not null" json:"created_by"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`

	Creator User `gorm:"foreignKey:CreatedBy" json:"creator,omitempty"`
}