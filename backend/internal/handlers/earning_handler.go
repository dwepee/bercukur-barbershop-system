package handlers

import (
	"net/http"

	"bercukur-api/internal/services"
	"bercukur-api/internal/utils"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type EarningHandler struct {
	earningService *services.EarningService
}

func NewEarningHandler(earningService *services.EarningService) *EarningHandler {
	return &EarningHandler{earningService: earningService}
}

func (h *EarningHandler) StartBooking(c *gin.Context) {
	bookingID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "ID booking tidak valid", "INVALID_ID")
		return
	}

	roleVal, roleExists := c.Get("role")
	userIDVal, userExists := c.Get("user_id")
	role, roleOK := roleVal.(string)
	userID, userOK := userIDVal.(uuid.UUID)
	if !roleExists || !userExists || !roleOK || !userOK || userID == uuid.Nil {
		utils.ErrorJSON(c, http.StatusUnauthorized, "Sesi autentikasi tidak valid", "UNAUTHORIZED")
		return
	}

	data, err := h.earningService.StartBooking(bookingID, role, userID)
	if err != nil {
		switch err.Error() {
		case "BOOKING_NOT_FOUND":
			utils.ErrorJSON(c, http.StatusNotFound, "Booking tidak ditemukan", "BOOKING_NOT_FOUND")
		case "FORBIDDEN_BOOKING":
			utils.ErrorJSON(c, http.StatusForbidden, "Anda tidak berhak memulai booking milik kapster lain", "FORBIDDEN_BOOKING")
		case "INVALID_BOOKING_STATUS":
			utils.ErrorJSON(c, http.StatusConflict, "Hanya booking berstatus confirmed yang bisa dimulai", "INVALID_BOOKING_STATUS")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal memulai layanan booking", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Layanan cukur dimulai (in_progress)", data)
}

func (h *EarningHandler) CompleteBooking(c *gin.Context) {
	bookingID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "ID booking tidak valid", "INVALID_ID")
		return
	}

	roleVal, roleExists := c.Get("role")
	userIDVal, userExists := c.Get("user_id")
	role, roleOK := roleVal.(string)
	userID, userOK := userIDVal.(uuid.UUID)
	if !roleExists || !userExists || !roleOK || !userOK || userID == uuid.Nil {
		utils.ErrorJSON(c, http.StatusUnauthorized, "Sesi autentikasi tidak valid", "UNAUTHORIZED")
		return
	}

	data, err := h.earningService.CompleteBooking(bookingID, role, userID)
	if err != nil {
		switch err.Error() {
		case "BOOKING_NOT_FOUND":
			utils.ErrorJSON(c, http.StatusNotFound, "Booking tidak ditemukan", "BOOKING_NOT_FOUND")
		case "FORBIDDEN_BOOKING":
			utils.ErrorJSON(c, http.StatusForbidden, "Anda tidak berhak menyelesaikan booking milik kapster lain", "FORBIDDEN_BOOKING")
		case "INVALID_BOOKING_STATUS":
			utils.ErrorJSON(c, http.StatusConflict, "Hanya booking berstatus in_progress yang bisa diselesaikan", "INVALID_BOOKING_STATUS")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal menyelesaikan layanan booking", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Layanan selesai dan pendapatan kapster telah dicatat", data)
}

func (h *EarningHandler) MyEarnings(c *gin.Context) {
	userIDVal, exists := c.Get("user_id")
	userID, ok := userIDVal.(uuid.UUID)
	if !exists || !ok || userID == uuid.Nil {
		utils.ErrorJSON(c, http.StatusUnauthorized, "Sesi autentikasi tidak valid", "UNAUTHORIZED")
		return
	}

	fromStr := c.Query("from")
	toStr := c.Query("to")

	data, err := h.earningService.GetBarberEarningsByUserID(userID, fromStr, toStr)
	if err != nil {
		switch err.Error() {
		case "BARBER_PROFILE_NOT_FOUND":
			utils.ErrorJSON(c, http.StatusNotFound, "Profil kapster tidak ditemukan", "BARBER_PROFILE_NOT_FOUND")
		case "INVALID_DATE":
			utils.ErrorJSON(c, http.StatusBadRequest, "Format tanggal filter harus YYYY-MM-DD", "INVALID_DATE")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal memuat rekap pendapatan kapster", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Rekap pendapatan kapster berhasil dimuat", data)
}

func (h *EarningHandler) AdminEarnings(c *gin.Context) {
	barberIDStr := c.Query("barber_id")
	fromStr := c.Query("from")
	toStr := c.Query("to")

	data, err := h.earningService.ListAllEarnings(barberIDStr, fromStr, toStr)
	if err != nil {
		switch err.Error() {
		case "INVALID_BARBER_ID":
			utils.ErrorJSON(c, http.StatusBadRequest, "ID kapster tidak valid", "INVALID_BARBER_ID")
		case "INVALID_DATE":
			utils.ErrorJSON(c, http.StatusBadRequest, "Format tanggal filter harus YYYY-MM-DD", "INVALID_DATE")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal memuat rekap pendapatan", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Rekap pendapatan seluruh kapster berhasil dimuat", data)
}