package services

import (
	"errors"
	"strings"
	"time"

	"bercukur-api/internal/models"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type ExpenseService struct {
	db *gorm.DB
}

func NewExpenseService(db *gorm.DB) *ExpenseService {
	return &ExpenseService{db: db}
}

type CreateExpenseInput struct {
	Category    string  `json:"category" binding:"required,min=2"`
	Title       string  `json:"title" binding:"required,min=2"`
	Amount      float64 `json:"amount" binding:"required,gt=0"`
	ExpenseDate string  `json:"expense_date" binding:"required"`
	Notes       string  `json:"notes"`
}

type UpdateExpenseInput struct {
	Category    string  `json:"category" binding:"required,min=2"`
	Title       string  `json:"title" binding:"required,min=2"`
	Amount      float64 `json:"amount" binding:"required,gt=0"`
	ExpenseDate string  `json:"expense_date" binding:"required"`
	Notes       string  `json:"notes"`
}

type ExpenseListResult struct {
	Month       string                    `json:"month"`
	TotalAmount float64                   `json:"total_amount"`
	TotalCount  int                       `json:"total_count"`
	Items       []models.OperationalExpense `json:"items"`
}

func parseExpenseDate(dateStr string) (time.Time, error) {
	clean := strings.TrimSpace(dateStr)
	parsed, err := time.Parse("2006-01-02", clean)
	if err != nil {
		return time.Time{}, errors.New("INVALID_DATE")
	}
	return time.Date(parsed.Year(), parsed.Month(), parsed.Day(), 0, 0, 0, 0, time.Local), nil
}

func (s *ExpenseService) Create(createdBy uuid.UUID, input CreateExpenseInput) (*models.OperationalExpense, error) {
	if input.Amount <= 0 {
		return nil, errors.New("INVALID_AMOUNT")
	}

	expDate, err := parseExpenseDate(input.ExpenseDate)
	if err != nil {
		return nil, err
	}

	cleanCat := strings.ToLower(strings.TrimSpace(input.Category))
	cleanTitle := strings.TrimSpace(input.Title)
	if cleanCat == "" || cleanTitle == "" {
		return nil, errors.New("VALIDATION_ERROR")
	}

	record := models.OperationalExpense{
		Category:    cleanCat,
		Title:       cleanTitle,
		Amount:      input.Amount,
		ExpenseDate: expDate,
		Notes:       strings.TrimSpace(input.Notes),
		CreatedBy:   createdBy,
	}

	if err := s.db.Create(&record).Error; err != nil {
		return nil, err
	}

	if err := s.db.Preload("Creator").First(&record, "id = ?", record.ID).Error; err != nil {
		return nil, err
	}

	return &record, nil
}

func (s *ExpenseService) ListByMonth(monthStr string, category string) (*ExpenseListResult, error) {
	monthLabel, start, end, err := parseMonthRange(monthStr)
	if err != nil {
		return nil, err
	}

	query := s.db.
		Preload("Creator").
		Where("expense_date >= ? AND expense_date < ?", start, end).
		Order("expense_date DESC, created_at DESC")

	cleanCat := strings.ToLower(strings.TrimSpace(category))
	if cleanCat != "" {
		query = query.Where("LOWER(category) = ?", cleanCat)
	}

	items := make([]models.OperationalExpense, 0)
	if err := query.Find(&items).Error; err != nil {
		return nil, err
	}

	var total float64
	for _, it := range items {
		total += it.Amount
	}

	return &ExpenseListResult{
		Month:       monthLabel,
		TotalAmount: total,
		TotalCount:  len(items),
		Items:       items,
	}, nil
}

func (s *ExpenseService) Update(id uuid.UUID, input UpdateExpenseInput) (*models.OperationalExpense, error) {
	if id == uuid.Nil {
		return nil, errors.New("INVALID_ID")
	}
	if input.Amount <= 0 {
		return nil, errors.New("INVALID_AMOUNT")
	}

	expDate, err := parseExpenseDate(input.ExpenseDate)
	if err != nil {
		return nil, err
	}

	cleanCat := strings.ToLower(strings.TrimSpace(input.Category))
	cleanTitle := strings.TrimSpace(input.Title)
	if cleanCat == "" || cleanTitle == "" {
		return nil, errors.New("VALIDATION_ERROR")
	}

	var record models.OperationalExpense
	if err := s.db.First(&record, "id = ?", id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("EXPENSE_NOT_FOUND")
		}
		return nil, err
	}

	updates := map[string]interface{}{
		"category":     cleanCat,
		"title":        cleanTitle,
		"amount":       input.Amount,
		"expense_date": expDate,
		"notes":        strings.TrimSpace(input.Notes),
		"updated_at":   time.Now(),
	}

	if err := s.db.Model(&record).Where("id = ?", record.ID).Updates(updates).Error; err != nil {
		return nil, err
	}

	if err := s.db.Preload("Creator").First(&record, "id = ?", record.ID).Error; err != nil {
		return nil, err
	}

	return &record, nil
}

func (s *ExpenseService) Delete(id uuid.UUID) error {
	if id == uuid.Nil {
		return errors.New("INVALID_ID")
	}

	res := s.db.Delete(&models.OperationalExpense{}, "id = ?", id)
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return errors.New("EXPENSE_NOT_FOUND")
	}
	return nil
}