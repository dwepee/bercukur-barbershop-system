package services

import (
	"errors"
	"strings"
	"time"

	"bercukur-api/internal/models"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type ManualCommissionService struct {
	db *gorm.DB
}

func NewManualCommissionService(db *gorm.DB) *ManualCommissionService {
	return &ManualCommissionService{db: db}
}

type CreateManualCommissionInput struct {
	StaffUserID uuid.UUID `json:"staff_user_id" binding:"required"`
	Amount      float64   `json:"amount" binding:"required,gt=0"`
	Notes       string    `json:"notes" binding:"required,min=2"`
}

type ManualCommissionListResult struct {
	Month       string                    `json:"month"`
	TotalAmount float64                   `json:"total_amount"`
	TotalCount  int                       `json:"total_count"`
	Items       []models.ManualCommission `json:"items"`
}

func parseMonthRange(monthStr string) (string, time.Time, time.Time, error) {
	target := strings.TrimSpace(monthStr)
	if target == "" {
		target = time.Now().Format("2006-01")
	}

	parsed, err := time.Parse("2006-01", target)
	if err != nil {
		return "", time.Time{}, time.Time{}, errors.New("INVALID_MONTH")
	}

	start := time.Date(parsed.Year(), parsed.Month(), 1, 0, 0, 0, 0, time.Local)
	end := start.AddDate(0, 1, 0)
	return target, start, end, nil
}

func (s *ManualCommissionService) Create(createdBy uuid.UUID, input CreateManualCommissionInput) (*models.ManualCommission, error) {
	if input.StaffUserID == uuid.Nil {
		return nil, errors.New("INVALID_STAFF_USER")
	}
	if input.Amount <= 0 {
		return nil, errors.New("INVALID_AMOUNT")
	}
	cleanNotes := strings.TrimSpace(input.Notes)
	if cleanNotes == "" {
		return nil, errors.New("VALIDATION_ERROR")
	}

	var staffUser models.User
	if err := s.db.First(&staffUser, "id = ?", input.StaffUserID).Error; err != nil {
		return nil, errors.New("STAFF_NOT_FOUND")
	}
	if !staffUser.IsActive || (staffUser.Role != "barber" && staffUser.Role != "admin") {
		return nil, errors.New("INVALID_STAFF_ROLE")
	}

	var barberIDPtr *uuid.UUID
	if staffUser.Role == "barber" {
		var barber models.Barber
		if err := s.db.First(&barber, "user_id = ?", staffUser.ID).Error; err == nil {
			barberIDPtr = &barber.ID
		}
	}

	record := models.ManualCommission{
		StaffUserID: staffUser.ID,
		BarberID:    barberIDPtr,
		StaffRole:   staffUser.Role,
		Amount:      input.Amount,
		Notes:       cleanNotes,
		CreatedBy:   createdBy,
	}

	if err := s.db.Create(&record).Error; err != nil {
		return nil, err
	}

	if err := s.db.Preload("StaffUser").Preload("Barber").Preload("Creator").First(&record, "id = ?", record.ID).Error; err != nil {
		return nil, err
	}

	return &record, nil
}

func (s *ManualCommissionService) ListByMonth(monthStr string, staffRoleFilter string) (*ManualCommissionListResult, error) {
	monthLabel, start, end, err := parseMonthRange(monthStr)
	if err != nil {
		return nil, err
	}

	query := s.db.
		Preload("StaffUser").
		Preload("Barber").
		Preload("Creator").
		Where("created_at >= ? AND created_at < ?", start, end).
		Order("created_at DESC")

	roleFilter := strings.TrimSpace(strings.ToLower(staffRoleFilter))
	if roleFilter != "" {
		if roleFilter != "barber" && roleFilter != "admin" {
			return nil, errors.New("INVALID_STAFF_ROLE")
		}
		query = query.Where("staff_role = ?", roleFilter)
	}

	items := make([]models.ManualCommission, 0)
	if err := query.Find(&items).Error; err != nil {
		return nil, err
	}

	var total float64
	for _, it := range items {
		total += it.Amount
	}

	return &ManualCommissionListResult{
		Month:       monthLabel,
		TotalAmount: total,
		TotalCount:  len(items),
		Items:       items,
	}, nil
}