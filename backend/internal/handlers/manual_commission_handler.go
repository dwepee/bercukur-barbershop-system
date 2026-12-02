package handlers

import (
	"net/http"

	"bercukur-api/internal/services"
	"bercukur-api/internal/utils"

	"github.com/gin-gonic/gin"
	
)

type ManualCommissionHandler struct {
	commissionService *services.ManualCommissionService
}

func NewManualCommissionHandler(commissionService *services.ManualCommissionService) *ManualCommissionHandler {
	return &ManualCommissionHandler{commissionService: commissionService}
}

func (h *ManualCommissionHandler) Create(c *gin.Context) {
	ownerID, ok := extractOwnerID(c)
	if !ok {
		return
	}

	var input services.CreateManualCommissionInput
	if err := c.ShouldBindJSON(&input); err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "Data komisi manual tidak valid", "VALIDATION_ERROR")
		return
	}

	record, err := h.commissionService.Create(ownerID, input)
	if err != nil {
		switch err.Error() {
		case "INVALID_STAFF_USER", "INVALID_AMOUNT", "VALIDATION_ERROR":
			utils.ErrorJSON(c, http.StatusBadRequest, "Parameter komisi manual tidak valid", "VALIDATION_ERROR")
		case "STAFF_NOT_FOUND":
			utils.ErrorJSON(c, http.StatusNotFound, "Akun staf tidak ditemukan", "STAFF_NOT_FOUND")
		case "INVALID_STAFF_ROLE":
			utils.ErrorJSON(c, http.StatusBadRequest, "Komisi manual hanya dapat diberikan ke role barber atau admin aktif", "INVALID_STAFF_ROLE")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal mencatat komisi manual", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusCreated, "Komisi manual berhasil dicatat", record)
}

func (h *ManualCommissionHandler) List(c *gin.Context) {
	if _, ok := extractOwnerID(c); !ok {
		return
	}

	month := c.Query("month")
	staffRole := c.Query("role")

	res, err := h.commissionService.ListByMonth(month, staffRole)
	if err != nil {
		switch err.Error() {
		case "INVALID_MONTH":
			utils.ErrorJSON(c, http.StatusBadRequest, "Format bulan harus YYYY-MM", "INVALID_MONTH")
		case "INVALID_STAFF_ROLE":
			utils.ErrorJSON(c, http.StatusBadRequest, "Filter role harus barber atau admin", "INVALID_STAFF_ROLE")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal memuat daftar komisi manual", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Daftar komisi manual berhasil dimuat", res)
}