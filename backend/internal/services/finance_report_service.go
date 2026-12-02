package services

import (
	"bercukur-api/internal/models"

	"gorm.io/gorm"
)

type FinanceReportService struct {
	db *gorm.DB
}

func NewFinanceReportService(db *gorm.DB) *FinanceReportService {
	return &FinanceReportService{db: db}
}

type MonthlyFinanceReport struct {
	Month                      string  `json:"month"`
	CompletedBookingsCount     int64   `json:"completed_bookings_count"`
	GrossServiceRevenue        float64 `json:"gross_service_revenue"`
	AutomaticBarberCommissions float64 `json:"automatic_barber_commissions"`
	ManualCommissions          float64 `json:"manual_commissions"`
	ManualBarberCommissions    float64 `json:"manual_barber_commissions"`
	ManualAdminCommissions     float64 `json:"manual_admin_commissions"`
	OperationalExpenses        float64 `json:"operational_expenses"`
	TotalDeductions            float64 `json:"total_deductions"`
	NetProfit                  float64 `json:"net_profit"`
}

func (s *FinanceReportService) GetMonthlyReport(monthStr string) (*MonthlyFinanceReport, error) {
	monthLabel, start, end, err := parseMonthRange(monthStr)
	if err != nil {
		return nil, err
	}

	var completedCount int64
	if err := s.db.Model(&models.Booking{}).
		Where("status = ? AND updated_at >= ? AND updated_at < ?", "completed", start, end).
		Count(&completedCount).Error; err != nil {
		return nil, err
	}

	var grossRevenue float64
	if err := s.db.Model(&models.Booking{}).
		Where("status = ? AND updated_at >= ? AND updated_at < ?", "completed", start, end).
		Select("COALESCE(SUM(service_price_snapshot), 0)").
		Scan(&grossRevenue).Error; err != nil {
		return nil, err
	}

	var autoBarberCommissions float64
	if err := s.db.Model(&models.BarberEarning{}).
		Joins("JOIN bookings ON bookings.id = barber_earnings.booking_id").
		Where("bookings.status = ? AND bookings.updated_at >= ? AND bookings.updated_at < ?", "completed", start, end).
		Select("COALESCE(SUM(barber_earnings.barber_income), 0)").
		Scan(&autoBarberCommissions).Error; err != nil {
		return nil, err
	}

	var manualBarberCommissions float64
	if err := s.db.Model(&models.ManualCommission{}).
		Where("staff_role = ? AND created_at >= ? AND created_at < ?", "barber", start, end).
		Select("COALESCE(SUM(amount), 0)").
		Scan(&manualBarberCommissions).Error; err != nil {
		return nil, err
	}

	var manualAdminCommissions float64
	if err := s.db.Model(&models.ManualCommission{}).
		Where("staff_role = ? AND created_at >= ? AND created_at < ?", "admin", start, end).
		Select("COALESCE(SUM(amount), 0)").
		Scan(&manualAdminCommissions).Error; err != nil {
		return nil, err
	}

	manualCommissions := manualBarberCommissions + manualAdminCommissions

	var operationalExpenses float64
	if err := s.db.Model(&models.OperationalExpense{}).
		Where("expense_date >= ? AND expense_date < ?", start, end).
		Select("COALESCE(SUM(amount), 0)").
		Scan(&operationalExpenses).Error; err != nil {
		return nil, err
	}

	totalDeductions := autoBarberCommissions + manualCommissions + operationalExpenses
	netProfit := grossRevenue - totalDeductions

	return &MonthlyFinanceReport{
		Month:                      monthLabel,
		CompletedBookingsCount:     completedCount,
		GrossServiceRevenue:        grossRevenue,
		AutomaticBarberCommissions: autoBarberCommissions,
		ManualCommissions:          manualCommissions,
		ManualBarberCommissions:    manualBarberCommissions,
		ManualAdminCommissions:     manualAdminCommissions,
		OperationalExpenses:        operationalExpenses,
		TotalDeductions:            totalDeductions,
		NetProfit:                  netProfit,
	}, nil
}