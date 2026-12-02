package services

import (
	"errors"
	"time"

	"bercukur-api/internal/models"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type EarningService struct {
	db *gorm.DB
}

func NewEarningService(db *gorm.DB) *EarningService {
	return &EarningService{db: db}
}

type BarberEarningsSummary struct {
	BarberID           uuid.UUID              `json:"barber_id"`
	BarberName         string                 `json:"barber_name,omitempty"`
	TotalCompleted     int                    `json:"total_completed"`
	TotalServiceAmount float64                `json:"total_service_amount"`
	TotalBarberIncome  float64                `json:"total_barber_income"`
	CommissionRate     float64                `json:"commission_rate"`
	Earnings           []models.BarberEarning `json:"earnings"`
}

const defaultBarberCommissionRate = 0.50

func (s *EarningService) canOperateOnBooking(db *gorm.DB, booking models.Booking, role string, userID uuid.UUID) bool {
	if role == "owner" || role == "admin" {
		return true
	}
	if role == "barber" {
		var barber models.Barber
		if err := db.First(&barber, "user_id = ?", userID).Error; err == nil {
			return barber.ID == booking.BarberID
		}
	}
	return false
}

func (s *EarningService) StartBooking(bookingID uuid.UUID, role string, userID uuid.UUID) (*models.Booking, error) {
	var booking models.Booking
	if err := s.db.Preload("Barber.User").Preload("Service").First(&booking, "id = ?", bookingID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("BOOKING_NOT_FOUND")
		}
		return nil, err
	}

	if !s.canOperateOnBooking(s.db, booking, role, userID) {
		return nil, errors.New("FORBIDDEN_BOOKING")
	}

	if booking.Status != "confirmed" {
		return nil, errors.New("INVALID_BOOKING_STATUS")
	}

	res := s.db.Model(&models.Booking{}).
		Where("id = ? AND status = ?", booking.ID, "confirmed").
		Update("status", "in_progress")
	if res.Error != nil {
		return nil, res.Error
	}
	if res.RowsAffected == 0 {
		return nil, errors.New("INVALID_BOOKING_STATUS")
	}

	booking.Status = "in_progress"
	return &booking, nil
}

func (s *EarningService) CompleteBooking(bookingID uuid.UUID, role string, userID uuid.UUID) (*models.Booking, error) {
	var updated models.Booking

	err := s.db.Transaction(func(tx *gorm.DB) error {
		var booking models.Booking
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&booking, "id = ?", bookingID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return errors.New("BOOKING_NOT_FOUND")
			}
			return err
		}

		if !s.canOperateOnBooking(tx, booking, role, userID) {
			return errors.New("FORBIDDEN_BOOKING")
		}

		if booking.Status != "in_progress" {
			return errors.New("INVALID_BOOKING_STATUS")
		}

		if err := tx.Model(&models.Booking{}).
			Where("id = ?", booking.ID).
			Update("status", "completed").Error; err != nil {
			return err
		}

		barberIncome := booking.ServicePriceSnapshot * defaultBarberCommissionRate
		earning := models.BarberEarning{
			BookingID:     booking.ID,
			BarberID:      booking.BarberID,
			ServiceAmount: booking.ServicePriceSnapshot,
			BarberIncome:  barberIncome,
			CompletedAt:   time.Now(),
		}
		if err := tx.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "booking_id"}},
			DoNothing: true,
		}).Create(&earning).Error; err != nil {
			return err
		}

		if err := tx.Preload("Barber.User").Preload("Service").First(&updated, "id = ?", booking.ID).Error; err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	return &updated, nil
}

func (s *EarningService) GetBarberEarningsByUserID(userID uuid.UUID, fromStr, toStr string) (*BarberEarningsSummary, error) {
	var barber models.Barber
	if err := s.db.Preload("User").First(&barber, "user_id = ?", userID).Error; err != nil {
		return nil, errors.New("BARBER_PROFILE_NOT_FOUND")
	}
	return s.GetEarningsByBarberID(barber.ID, barber.User.FullName, fromStr, toStr)
}

func (s *EarningService) GetEarningsByBarberID(barberID uuid.UUID, barberName, fromStr, toStr string) (*BarberEarningsSummary, error) {
	query := s.db.Preload("Booking.Service").Where("barber_id = ?", barberID).Order("completed_at DESC")

	if fromStr != "" {
		if _, err := time.Parse("2006-01-02", fromStr); err != nil {
			return nil, errors.New("INVALID_DATE")
		}
		query = query.Where("DATE(completed_at) >= ?", fromStr)
	}
	if toStr != "" {
		if _, err := time.Parse("2006-01-02", toStr); err != nil {
			return nil, errors.New("INVALID_DATE")
		}
		query = query.Where("DATE(completed_at) <= ?", toStr)
	}

	rows := make([]models.BarberEarning, 0)
	if err := query.Find(&rows).Error; err != nil {
		return nil, err
	}

	var totalService, totalIncome float64
	for _, r := range rows {
		totalService += r.ServiceAmount
		totalIncome += r.BarberIncome
	}

	return &BarberEarningsSummary{
		BarberID:           barberID,
		BarberName:         barberName,
		TotalCompleted:     len(rows),
		TotalServiceAmount: totalService,
		TotalBarberIncome:  totalIncome,
		CommissionRate:     defaultBarberCommissionRate,
		Earnings:           rows,
	}, nil
}

func (s *EarningService) ListAllEarnings(barberIDStr, fromStr, toStr string) ([]BarberEarningsSummary, error) {
	var barbers []models.Barber
	q := s.db.Preload("User")
	if barberIDStr != "" {
		bID, err := uuid.Parse(barberIDStr)
		if err != nil {
			return nil, errors.New("INVALID_BARBER_ID")
		}
		q = q.Where("id = ?", bID)
	}
	if err := q.Order("created_at ASC").Find(&barbers).Error; err != nil {
		return nil, err
	}

	summaries := make([]BarberEarningsSummary, 0, len(barbers))
	for _, b := range barbers {
		sum, err := s.GetEarningsByBarberID(b.ID, b.User.FullName, fromStr, toStr)
		if err != nil {
			return nil, err
		}
		summaries = append(summaries, *sum)
	}
	return summaries, nil
}