package handlers

import (
	"net/http"
	"time"

	"bercukur-api/internal/services"
	"bercukur-api/internal/utils"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type BookingHandler struct {
	bookingService *services.BookingService
}

func NewBookingHandler(bookingService *services.BookingService) *BookingHandler {
	return &BookingHandler{bookingService: bookingService}
}

func (h *BookingHandler) GetBarberSchedule(c *gin.Context) {
	barberID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "ID kapster tidak valid", "INVALID_BARBER_ID")
		return
	}

	dateStr := c.Query("date")
	if dateStr == "" {
		dateStr = time.Now().Format("2006-01-02")
	}

	data, err := h.bookingService.GetBarberSchedule(barberID, dateStr)
	if err != nil {
		switch err.Error() {
		case "INVALID_DATE":
			utils.ErrorJSON(c, http.StatusBadRequest, "Format tanggal harus YYYY-MM-DD", "INVALID_DATE")
		case "BARBER_NOT_FOUND":
			utils.ErrorJSON(c, http.StatusNotFound, "Kapster tidak ditemukan", "BARBER_NOT_FOUND")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal memuat jadwal kapster", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Jadwal kapster berhasil dimuat", data)
}

func (h *BookingHandler) CreateBooking(c *gin.Context) {
	var input services.CreateBookingInput
	if err := c.ShouldBindJSON(&input); err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "Data pengajuan booking tidak lengkap atau tidak valid", "VALIDATION_ERROR")
		return
	}

	data, err := h.bookingService.CreateBooking(input)
	if err != nil {
		switch err.Error() {
		case "INVALID_DATE":
			utils.ErrorJSON(c, http.StatusBadRequest, "Format tanggal harus YYYY-MM-DD", "INVALID_DATE")
		case "INVALID_TIME":
			utils.ErrorJSON(c, http.StatusBadRequest, "Format jam harus HH:MM", "INVALID_TIME")
		case "INVALID_BARBER_ID", "INVALID_SERVICE_ID":
			utils.ErrorJSON(c, http.StatusBadRequest, "ID kapster atau layanan tidak valid", "INVALID_ID")
		case "BARBER_NOT_FOUND", "SERVICE_NOT_FOUND":
			utils.ErrorJSON(c, http.StatusNotFound, "Kapster atau layanan tidak ditemukan", "NOT_FOUND")
		case "BARBER_OFF":
			utils.ErrorJSON(c, http.StatusConflict, "Kapster sedang libur (off) pada jadwal tersebut", "BARBER_OFF")
		case "SLOT_ALREADY_BOOKED":
			utils.ErrorJSON(c, http.StatusConflict, "Slot jam tersebut sudah terisi untuk kapster ini", "SLOT_ALREADY_BOOKED")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal membuat booking", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusCreated, "Pengajuan booking berhasil dikirim", data)
}

func (h *BookingHandler) TrackBooking(c *gin.Context) {
	code := c.Query("code")
	phone := c.Query("phone")
	if code == "" || phone == "" {
		utils.ErrorJSON(c, http.StatusBadRequest, "Kode booking dan nomor WA wajib diisi", "VALIDATION_ERROR")
		return
	}

	data, err := h.bookingService.TrackBooking(code, phone)
	if err != nil {
		if err.Error() == "BOOKING_NOT_FOUND" {
			utils.ErrorJSON(c, http.StatusNotFound, "Data booking tidak ditemukan", "BOOKING_NOT_FOUND")
			return
		}
		utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal melacak booking", "INTERNAL_ERROR")
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Detail booking berhasil ditemukan", data)
}

func (h *BookingHandler) UploadDPProof(c *gin.Context) {
	bookingID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "ID booking tidak valid", "INVALID_ID")
		return
	}

	fileHeader, err := c.FormFile("proof")
	if err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "File bukti transfer QRIS (field 'proof') wajib diunggah", "FILE_REQUIRED")
		return
	}

	data, err := h.bookingService.UploadDPProof(bookingID, fileHeader)
	if err != nil {
		switch err.Error() {
		case "FILE_TOO_LARGE":
			utils.ErrorJSON(c, http.StatusBadRequest, "Ukuran file melebihi batas maksimal yang diizinkan", "FILE_TOO_LARGE")
		case "INVALID_FILE_TYPE":
			utils.ErrorJSON(c, http.StatusBadRequest, "Format file harus JPG, JPEG, PNG, atau WEBP", "INVALID_FILE_TYPE")
		case "BOOKING_NOT_FOUND":
			utils.ErrorJSON(c, http.StatusNotFound, "Booking tidak ditemukan", "BOOKING_NOT_FOUND")
		case "INVALID_BOOKING_STATUS":
			utils.ErrorJSON(c, http.StatusConflict, "Bukti DP hanya dapat diunggah saat status menunggu DP", "INVALID_BOOKING_STATUS")
		case "DP_DEADLINE_EXPIRED":
			utils.ErrorJSON(c, http.StatusConflict, "Batas waktu unggah DP sudah terlewati", "DP_DEADLINE_EXPIRED")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal mengunggah bukti DP", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Bukti transfer DP berhasil diunggah", data)
}

func (h *BookingHandler) ListTimeline(c *gin.Context) {
	dateStr := c.Query("date")
	barberIDStr := c.Query("barber_id")

	data, err := h.bookingService.ListBookingsForTimeline(dateStr, barberIDStr)
	if err != nil {
		switch err.Error() {
		case "INVALID_DATE":
			utils.ErrorJSON(c, http.StatusBadRequest, "Format tanggal harus YYYY-MM-DD", "INVALID_DATE")
		case "INVALID_BARBER_ID":
			utils.ErrorJSON(c, http.StatusBadRequest, "ID kapster tidak valid", "INVALID_BARBER_ID")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal memuat timeline booking", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Timeline booking berhasil dimuat", data)
}

func (h *BookingHandler) ListBarberQueue(c *gin.Context) {
	userIDVal, exists := c.Get("user_id")
	userID, ok := userIDVal.(uuid.UUID)
	if !exists || !ok || userID == uuid.Nil {
		utils.ErrorJSON(c, http.StatusUnauthorized, "Sesi autentikasi tidak valid", "UNAUTHORIZED")
		return
	}

	dateStr := c.Query("date")
	data, err := h.bookingService.ListBookingsForBarberUser(userID, dateStr)
	if err != nil {
		switch err.Error() {
		case "BARBER_NOT_FOUND":
			utils.ErrorJSON(c, http.StatusNotFound, "Profil kapster tidak ditemukan", "BARBER_NOT_FOUND")
		case "INVALID_DATE":
			utils.ErrorJSON(c, http.StatusBadRequest, "Format tanggal harus YYYY-MM-DD", "INVALID_DATE")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal memuat antrean kapster", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Antrean kapster berhasil dimuat", data)
}

func (h *BookingHandler) ApproveBooking(c *gin.Context) {
	bookingID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "ID booking tidak valid", "INVALID_ID")
		return
	}

	userIDVal, _ := c.Get("user_id")
	actorID, _ := userIDVal.(uuid.UUID)

	data, err := h.bookingService.ApproveBooking(bookingID, actorID)
	if err != nil {
		switch err.Error() {
		case "BOOKING_NOT_FOUND":
			utils.ErrorJSON(c, http.StatusNotFound, "Booking tidak ditemukan", "BOOKING_NOT_FOUND")
		case "INVALID_BOOKING_STATUS":
			utils.ErrorJSON(c, http.StatusConflict, "Hanya booking berstatus pending_approval yang bisa disetujui", "INVALID_BOOKING_STATUS")
		case "SLOT_ALREADY_BOOKED":
			utils.ErrorJSON(c, http.StatusConflict, "Slot jam sudah terisi oleh booking terkonfirmasi", "SLOT_ALREADY_BOOKED")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal menyetujui booking", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Jadwal booking disetujui, menunggu pembayaran DP 50%", data)
}

func (h *BookingHandler) RescheduleBooking(c *gin.Context) {
	bookingID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "ID booking tidak valid", "INVALID_ID")
		return
	}

	var input services.RescheduleBookingInput
	if err := c.ShouldBindJSON(&input); err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "Tanggal dan jam baru wajib diisi", "VALIDATION_ERROR")
		return
	}

	data, err := h.bookingService.RescheduleBooking(bookingID, input)
	if err != nil {
		switch err.Error() {
		case "INVALID_DATE":
			utils.ErrorJSON(c, http.StatusBadRequest, "Format tanggal harus YYYY-MM-DD", "INVALID_DATE")
		case "INVALID_TIME":
			utils.ErrorJSON(c, http.StatusBadRequest, "Format jam harus HH:MM", "INVALID_TIME")
		case "BOOKING_NOT_FOUND":
			utils.ErrorJSON(c, http.StatusNotFound, "Booking tidak ditemukan", "BOOKING_NOT_FOUND")
		case "SLOT_ALREADY_BOOKED":
			utils.ErrorJSON(c, http.StatusConflict, "Slot tujuan sudah terisi", "SLOT_ALREADY_BOOKED")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal mengubah jadwal booking", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Jadwal booking berhasil diubah", data)
}

func (h *BookingHandler) RejectBooking(c *gin.Context) {
	bookingID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "ID booking tidak valid", "INVALID_ID")
		return
	}

	var input services.RejectBookingInput
	if err := c.ShouldBindJSON(&input); err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "Alasan penolakan wajib diisi", "VALIDATION_ERROR")
		return
	}

	data, err := h.bookingService.RejectBooking(bookingID, input.Reason)
	if err != nil {
		if err.Error() == "BOOKING_NOT_FOUND" {
			utils.ErrorJSON(c, http.StatusNotFound, "Booking tidak ditemukan", "BOOKING_NOT_FOUND")
			return
		}
		utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal menolak booking", "INTERNAL_ERROR")
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Booking berhasil ditolak", data)
}

func (h *BookingHandler) VerifyDP(c *gin.Context) {
	bookingID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "ID booking tidak valid", "INVALID_ID")
		return
	}

	userIDVal, _ := c.Get("user_id")
	actorID, _ := userIDVal.(uuid.UUID)

	data, err := h.bookingService.VerifyDP(bookingID, actorID)
	if err != nil {
		switch err.Error() {
		case "BOOKING_NOT_FOUND":
			utils.ErrorJSON(c, http.StatusNotFound, "Booking tidak ditemukan", "BOOKING_NOT_FOUND")
		case "INVALID_BOOKING_STATUS":
			utils.ErrorJSON(c, http.StatusConflict, "Status booking tidak valid untuk verifikasi DP", "INVALID_BOOKING_STATUS")
		case "SLOT_ALREADY_BOOKED":
			utils.ErrorJSON(c, http.StatusConflict, "Slot sudah terkonfirmasi untuk booking lain", "SLOT_ALREADY_BOOKED")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal memverifikasi DP", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Pembayaran DP diverifikasi, slot booking terkonfirmasi", data)
}