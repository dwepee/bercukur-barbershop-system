package handlers

import (
	"net/http"

	"bercukur-api/internal/services"
	"bercukur-api/internal/utils"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type FinanceAuthHandler struct {
	financeAuthService *services.FinanceAuthService
}

func NewFinanceAuthHandler(financeAuthService *services.FinanceAuthService) *FinanceAuthHandler {
	return &FinanceAuthHandler{financeAuthService: financeAuthService}
}

type setupFinancePasswordInput struct {
	Password string `json:"password" binding:"required,min=6"`
}

type verifyFinancePasswordInput struct {
	Password string `json:"password" binding:"required"`
}

type changeFinancePasswordInput struct {
	CurrentPassword string `json:"current_password" binding:"required"`
	NewPassword     string `json:"new_password" binding:"required,min=6"`
}

func extractOwnerID(c *gin.Context) (uuid.UUID, bool) {
	roleVal, _ := c.Get("role")
	role, _ := roleVal.(string)
	if role != "owner" {
		utils.ErrorJSON(c, http.StatusForbidden, "Akses khusus owner", "FORBIDDEN")
		return uuid.Nil, false
	}

	userIDVal, _ := c.Get("user_id")
	userID, ok := userIDVal.(uuid.UUID)
	if !ok || userID == uuid.Nil {
		utils.ErrorJSON(c, http.StatusUnauthorized, "User ID pada token tidak valid", "INVALID_TOKEN")
		return uuid.Nil, false
	}

	return userID, true
}

func (h *FinanceAuthHandler) Status(c *gin.Context) {
	userID, ok := extractOwnerID(c)
	if !ok {
		return
	}

	status, err := h.financeAuthService.GetStatus(userID)
	if err != nil {
		utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal mengecek status autentikasi keuangan", "INTERNAL_ERROR")
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Status autentikasi keuangan owner berhasil dimuat", status)
}

func (h *FinanceAuthHandler) SetupPassword(c *gin.Context) {
	userID, ok := extractOwnerID(c)
	if !ok {
		return
	}

	var input setupFinancePasswordInput
	if err := c.ShouldBindJSON(&input); err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "Password keuangan minimal 6 karakter", "VALIDATION_ERROR")
		return
	}

	if err := h.financeAuthService.SetupPassword(userID, input.Password); err != nil {
		switch err.Error() {
		case "FINANCE_PASSWORD_ALREADY_SET":
			utils.ErrorJSON(c, http.StatusConflict, "Password keuangan sudah dikonfigurasi, gunakan endpoint ubah password", "FINANCE_PASSWORD_ALREADY_SET")
		case "WEAK_FINANCE_PASSWORD":
			utils.ErrorJSON(c, http.StatusBadRequest, "Password keuangan minimal 6 karakter", "WEAK_FINANCE_PASSWORD")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal menyimpan password keuangan", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusCreated, "Password keuangan owner berhasil diatur", gin.H{"is_configured": true})
}

func (h *FinanceAuthHandler) VerifyPassword(c *gin.Context) {
	userID, ok := extractOwnerID(c)
	if !ok {
		return
	}

	var input verifyFinancePasswordInput
	if err := c.ShouldBindJSON(&input); err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "Password keuangan wajib diisi", "VALIDATION_ERROR")
		return
	}

	res, err := h.financeAuthService.VerifyPassword(userID, input.Password)
	if err != nil {
		switch err.Error() {
		case "FINANCE_PASSWORD_NOT_SET":
			utils.ErrorJSON(c, http.StatusConflict, "Password keuangan belum diatur, lakukan setup terlebih dahulu", "FINANCE_PASSWORD_NOT_SET")
		case "INVALID_FINANCE_PASSWORD":
			utils.ErrorJSON(c, http.StatusUnauthorized, "Password keuangan salah", "INVALID_FINANCE_PASSWORD")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal memverifikasi password keuangan", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Verifikasi password keuangan berhasil", res)
}

func (h *FinanceAuthHandler) ChangePassword(c *gin.Context) {
	userID, ok := extractOwnerID(c)
	if !ok {
		return
	}

	var input changeFinancePasswordInput
	if err := c.ShouldBindJSON(&input); err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "Password lama dan password baru (min. 6 karakter) wajib diisi", "VALIDATION_ERROR")
		return
	}

	if err := h.financeAuthService.ChangePassword(userID, input.CurrentPassword, input.NewPassword); err != nil {
		switch err.Error() {
		case "FINANCE_PASSWORD_NOT_SET":
			utils.ErrorJSON(c, http.StatusConflict, "Password keuangan belum diatur", "FINANCE_PASSWORD_NOT_SET")
		case "INVALID_FINANCE_PASSWORD":
			utils.ErrorJSON(c, http.StatusUnauthorized, "Password keuangan lama salah", "INVALID_FINANCE_PASSWORD")
		case "WEAK_FINANCE_PASSWORD":
			utils.ErrorJSON(c, http.StatusBadRequest, "Password keuangan baru minimal 6 karakter", "WEAK_FINANCE_PASSWORD")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal mengubah password keuangan", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Password keuangan owner berhasil diperbarui", nil)
}