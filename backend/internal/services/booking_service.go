package services

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"bercukur-api/internal/models"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type BookingService struct {
	db *gorm.DB
}

func NewBookingService(db *gorm.DB) *BookingService {
	return &BookingService{db: db}
}

var defaultDailySlots = []string{
	"09:00", "10:00", "11:00", "13:00", "14:00", "15:00", "16:00", "17:00", "19:00", "20:00",
}

type ScheduleSlotItem struct {
	Time      string `json:"time"`
	State     string `json:"state"` // available | pending | booked
	BookingID string `json:"booking_id,omitempty"`
}

type BarberScheduleResponse struct {
	BarberID     uuid.UUID          `json:"barber_id"`
	BarberStatus string             `json:"barber_status"`
	Date         string             `json:"date"`
	Slots        []ScheduleSlotItem `json:"slots"`
}

type CreateBookingInput struct {
	CustomerName  string `json:"customer_name" binding:"required,min=2"`
	CustomerPhone string `json:"customer_phone" binding:"required,min=8"`
	CustomerNotes string `json:"customer_notes"`
	BarberID      string `json:"barber_id" binding:"required,uuid"`
	ServiceID     string `json:"service_id" binding:"required,uuid"`
	BookingDate   string `json:"booking_date" binding:"required"` // YYYY-MM-DD
	BookingTime   string `json:"booking_time" binding:"required"` // HH:MM
}

type RescheduleBookingInput struct {
	BookingDate string `json:"booking_date" binding:"required"`
	BookingTime string `json:"booking_time" binding:"required"`
}

type RejectBookingInput struct {
	Reason string `json:"reason" binding:"required,min=3"`
}

type TimelineBookingItem struct {
	models.Booking
	HasConflict bool `json:"has_conflict"`
}

func generateBookingCode() string {
	b := make([]byte, 3)
	_, _ = rand.Read(b)
	return "BC-" + strings.ToUpper(hex.EncodeToString(b))
}

func (s *BookingService) GetBarberSchedule(barberID uuid.UUID, dateStr string) (*BarberScheduleResponse, error) {
	if _, err := time.Parse("2006-01-02", dateStr); err != nil {
		return nil, errors.New("INVALID_DATE")
	}

	var barber models.Barber
	if err := s.db.First(&barber, "id = ?", barberID).Error; err != nil {
		return nil, errors.New("BARBER_NOT_FOUND")
	}

	var bookings []models.Booking
	err := s.db.Where(
		"barber_id = ? AND booking_date = ? AND status IN ?",
		barberID, dateStr, []string{"pending_approval", "waiting_dp", "dp_uploaded", "confirmed", "in_progress"},
	).Find(&bookings).Error
	if err != nil {
		return nil, err
	}

	slotMap := make(map[string]models.Booking)
	for _, bk := range bookings {
		slotMap[bk.BookingTime] = bk
	}

	slots := make([]ScheduleSlotItem, 0, len(defaultDailySlots))
	for _, t := range defaultDailySlots {
		item := ScheduleSlotItem{
			Time:  t,
			State: "available",
		}
		if bk, exists := slotMap[t]; exists {
			item.BookingID = bk.ID.String()
			if bk.Status == "confirmed" || bk.Status == "in_progress" {
				item.State = "booked"
			} else {
				item.State = "pending"
			}
		}
		slots = append(slots, item)
	}

	return &BarberScheduleResponse{
		BarberID:     barber.ID,
		BarberStatus: barber.Status,
		Date:         dateStr,
		Slots:        slots,
	}, nil
}

func (s *BookingService) CreateBooking(input CreateBookingInput) (*models.Booking, error) {
	if _, err := time.Parse("2006-01-02", input.BookingDate); err != nil {
		return nil, errors.New("INVALID_DATE")
	}
	if _, err := time.Parse("15:04", input.BookingTime); err != nil {
		return nil, errors.New("INVALID_TIME")
	}

	barberID, err := uuid.Parse(input.BarberID)
	if err != nil {
		return nil, errors.New("INVALID_BARBER_ID")
	}
	serviceID, err := uuid.Parse(input.ServiceID)
	if err != nil {
		return nil, errors.New("INVALID_SERVICE_ID")
	}

	var barber models.Barber
	if err := s.db.Preload("User").First(&barber, "id = ?", barberID).Error; err != nil {
		return nil, errors.New("BARBER_NOT_FOUND")
	}
	if barber.Status == "off" {
		return nil, errors.New("BARBER_OFF")
	}

	var svc models.Service
	if err := s.db.First(&svc, "id = ? AND is_active = ?", serviceID, true).Error; err != nil {
		return nil, errors.New("SERVICE_NOT_FOUND")
	}

	// Cek apakah slot sudah dikunci oleh booking confirmed / in_progress
	var existingConfirmed int64
	if err := s.db.Model(&models.Booking{}).
		Where("barber_id = ? AND booking_date = ? AND booking_time = ? AND status IN ?",
			barberID, input.BookingDate, input.BookingTime, []string{"confirmed", "in_progress"}).
		Count(&existingConfirmed).Error; err != nil {
		return nil, err
	}
	if existingConfirmed > 0 {
		return nil, errors.New("SLOT_ALREADY_BOOKED")
	}

	dpAmount := svc.Price * 0.5
	remainingAmount := svc.Price - dpAmount

	var code string
	for i := 0; i < 5; i++ {
		candidate := generateBookingCode()
		var cnt int64
		s.db.Model(&models.Booking{}).Where("booking_code = ?", candidate).Count(&cnt)
		if cnt == 0 {
			code = candidate
			break
		}
	}
	if code == "" {
		code = fmt.Sprintf("BC-%d", time.Now().Unix()%1000000)
	}

	booking := models.Booking{
		BookingCode:          code,
		CustomerName:         strings.TrimSpace(input.CustomerName),
		CustomerPhone:        strings.TrimSpace(input.CustomerPhone),
		CustomerNotes:        strings.TrimSpace(input.CustomerNotes),
		BarberID:             barberID,
		ServiceID:            serviceID,
		BookingDate:          input.BookingDate,
		BookingTime:          input.BookingTime,
		ServicePriceSnapshot: svc.Price,
		DPAmount:             dpAmount,
		RemainingAmount:      remainingAmount,
		Status:               "pending_approval",
	}

	if err := s.db.Create(&booking).Error; err != nil {
		return nil, err
	}

	_ = s.db.Preload("Barber.User").Preload("Service").First(&booking, "id = ?", booking.ID).Error
	return &booking, nil
}

func (s *BookingService) TrackBooking(code, phone string) (*models.Booking, error) {
	cleanCode := strings.ToUpper(strings.TrimSpace(code))
	cleanPhone := strings.TrimSpace(phone)

	var booking models.Booking
	err := s.db.Preload("Barber.User").Preload("Service").
		Where("UPPER(booking_code) = ? AND customer_phone = ?", cleanCode, cleanPhone).
		First(&booking).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("BOOKING_NOT_FOUND")
		}
		return nil, err
	}
	return &booking, nil
}

func (s *BookingService) UploadDPProof(bookingID uuid.UUID, fileHeader *multipart.FileHeader) (*models.Booking, error) {
	maxMB := 2
	if envMB := os.Getenv("MAX_UPLOAD_SIZE_MB"); envMB != "" {
		if parsed, err := strconv.Atoi(envMB); err == nil && parsed > 0 {
			maxMB = parsed
		}
	}
	maxBytes := int64(maxMB) * 1024 * 1024
	if fileHeader.Size > maxBytes {
		return nil, errors.New("FILE_TOO_LARGE")
	}

	ext := strings.ToLower(filepath.Ext(fileHeader.Filename))
	allowedExts := map[string]bool{
		".jpg":  true,
		".jpeg": true,
		".png":  true,
		".webp": true,
	}
	if !allowedExts[ext] {
		return nil, errors.New("INVALID_FILE_TYPE")
	}

	var booking models.Booking
	if err := s.db.Preload("Barber.User").Preload("Service").First(&booking, "id = ?", bookingID).Error; err != nil {
		return nil, errors.New("BOOKING_NOT_FOUND")
	}

	if booking.Status != "waiting_dp" {
		return nil, errors.New("INVALID_BOOKING_STATUS")
	}

	if booking.DPDeadlineAt != nil && time.Now().After(*booking.DPDeadlineAt) {
		return nil, errors.New("DP_DEADLINE_EXPIRED")
	}

	uploadDir := os.Getenv("UPLOAD_DIR")
	if uploadDir == "" {
		uploadDir = "./uploads/payments"
	}
	if err := os.MkdirAll(uploadDir, os.ModePerm); err != nil {
		return nil, err
	}

	src, err := fileHeader.Open()
	if err != nil {
		return nil, err
	}
	defer src.Close()

	fileName := fmt.Sprintf("dp_%s_%d%s", booking.BookingCode, time.Now().Unix(), ext)
	dstPath := filepath.Join(uploadDir, fileName)

	dst, err := os.Create(dstPath)
	if err != nil {
		return nil, err
	}
	defer dst.Close()

	if _, err := io.Copy(dst, src); err != nil {
		return nil, err
	}

	now := time.Now()
	relURL := "/uploads/payments/" + fileName
	booking.DPProofURL = relURL
	booking.DPUploadedAt = &now
	booking.Status = "dp_uploaded"

	if err := s.db.Save(&booking).Error; err != nil {
		return nil, err
	}
	return &booking, nil
}

func (s *BookingService) ListBookingsForTimeline(dateStr, barberIDStr string) ([]TimelineBookingItem, error) {
	query := s.db.Preload("Barber.User").Preload("Service").Order("booking_time ASC, created_at ASC")
	if dateStr != "" {
		if _, err := time.Parse("2006-01-02", dateStr); err != nil {
			return nil, errors.New("INVALID_DATE")
		}
		query = query.Where("booking_date = ?", dateStr)
	}
	if barberIDStr != "" {
		bID, err := uuid.Parse(barberIDStr)
		if err != nil {
			return nil, errors.New("INVALID_BARBER_ID")
		}
		query = query.Where("barber_id = ?", bID)
	}

	var bookings []models.Booking
	if err := query.Find(&bookings).Error; err != nil {
		return nil, err
	}

	type slotKey struct {
		barberID uuid.UUID
		date     string
		time     string
	}
	slotCounts := make(map[slotKey]int)
	activeStatuses := map[string]bool{
		"pending_approval": true,
		"waiting_dp":       true,
		"dp_uploaded":      true,
		"confirmed":        true,
		"in_progress":      true,
	}

	for _, bk := range bookings {
		if activeStatuses[bk.Status] {
			slotCounts[slotKey{barberID: bk.BarberID, date: bk.BookingDate, time: bk.BookingTime}]++
		}
	}

	items := make([]TimelineBookingItem, 0, len(bookings))
	for _, bk := range bookings {
		hasConflict := activeStatuses[bk.Status] && slotCounts[slotKey{
			barberID: bk.BarberID,
			date:     bk.BookingDate,
			time:     bk.BookingTime,
		}] > 1
		items = append(items, TimelineBookingItem{
			Booking:     bk,
			HasConflict: hasConflict,
		})
	}
	return items, nil
}

func (s *BookingService) ListBookingsForBarberUser(userID uuid.UUID, dateStr string) ([]TimelineBookingItem, error) {
	var barber models.Barber
	if err := s.db.First(&barber, "user_id = ?", userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("BARBER_NOT_FOUND")
		}
		return nil, err
	}
	return s.ListBookingsForTimeline(dateStr, barber.ID.String())
}

func (s *BookingService) ApproveBooking(bookingID, actorUserID uuid.UUID) (*models.Booking, error) {
	var booking models.Booking
	if err := s.db.Preload("Barber.User").Preload("Service").First(&booking, "id = ?", bookingID).Error; err != nil {
		return nil, errors.New("BOOKING_NOT_FOUND")
	}

	if booking.Status != "pending_approval" {
		return nil, errors.New("INVALID_BOOKING_STATUS")
	}

	var conflict int64
	s.db.Model(&models.Booking{}).
		Where("id <> ? AND barber_id = ? AND booking_date = ? AND booking_time = ? AND status IN ?",
			booking.ID, booking.BarberID, booking.BookingDate, booking.BookingTime, []string{"confirmed", "in_progress"}).
		Count(&conflict)
	if conflict > 0 {
		return nil, errors.New("SLOT_ALREADY_BOOKED")
	}

	deadline := time.Now().Add(60 * time.Minute)
	booking.Status = "waiting_dp"
	booking.ApprovedBy = &actorUserID
	booking.DPDeadlineAt = &deadline

	if err := s.db.Save(&booking).Error; err != nil {
		return nil, err
	}
	return &booking, nil
}

func (s *BookingService) RescheduleBooking(bookingID uuid.UUID, input RescheduleBookingInput) (*models.Booking, error) {
	if _, err := time.Parse("2006-01-02", input.BookingDate); err != nil {
		return nil, errors.New("INVALID_DATE")
	}
	if _, err := time.Parse("15:04", input.BookingTime); err != nil {
		return nil, errors.New("INVALID_TIME")
	}

	var booking models.Booking
	if err := s.db.Preload("Barber.User").Preload("Service").First(&booking, "id = ?", bookingID).Error; err != nil {
		return nil, errors.New("BOOKING_NOT_FOUND")
	}

	var conflict int64
	s.db.Model(&models.Booking{}).
		Where("id <> ? AND barber_id = ? AND booking_date = ? AND booking_time = ? AND status IN ?",
			booking.ID, booking.BarberID, input.BookingDate, input.BookingTime, []string{"confirmed", "in_progress"}).
		Count(&conflict)
	if conflict > 0 {
		return nil, errors.New("SLOT_ALREADY_BOOKED")
	}

	booking.BookingDate = input.BookingDate
	booking.BookingTime = input.BookingTime
	if err := s.db.Save(&booking).Error; err != nil {
		return nil, err
	}
	return &booking, nil
}

func (s *BookingService) RejectBooking(bookingID uuid.UUID, reason string) (*models.Booking, error) {
	var booking models.Booking
	if err := s.db.Preload("Barber.User").Preload("Service").First(&booking, "id = ?", bookingID).Error; err != nil {
		return nil, errors.New("BOOKING_NOT_FOUND")
	}

	booking.Status = "rejected"
	booking.RejectionReason = strings.TrimSpace(reason)

	if err := s.db.Save(&booking).Error; err != nil {
		return nil, err
	}
	return &booking, nil
}

func (s *BookingService) VerifyDP(bookingID, actorUserID uuid.UUID) (*models.Booking, error) {
	var booking models.Booking
	if err := s.db.Preload("Barber.User").Preload("Service").First(&booking, "id = ?", bookingID).Error; err != nil {
		return nil, errors.New("BOOKING_NOT_FOUND")
	}

	if booking.Status != "dp_uploaded" && booking.Status != "waiting_dp" {
		return nil, errors.New("INVALID_BOOKING_STATUS")
	}

	var conflict int64
	s.db.Model(&models.Booking{}).
		Where("id <> ? AND barber_id = ? AND booking_date = ? AND booking_time = ? AND status IN ?",
			booking.ID, booking.BarberID, booking.BookingDate, booking.BookingTime, []string{"confirmed", "in_progress"}).
		Count(&conflict)
	if conflict > 0 {
		return nil, errors.New("SLOT_ALREADY_BOOKED")
	}

	booking.Status = "confirmed"
	booking.VerifiedBy = &actorUserID

	if err := s.db.Save(&booking).Error; err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "idx_unique_confirmed_slot") || strings.Contains(strings.ToLower(err.Error()), "duplicate key") {
			return nil, errors.New("SLOT_ALREADY_BOOKED")
		}
		return nil, err
	}
	return &booking, nil
}