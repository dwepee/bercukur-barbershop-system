package handlers

import (
	"net/http"

	"bercukur-api/internal/services"
	"bercukur-api/internal/utils"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type AuthHandler struct {
	authService *services.AuthService
}

func NewAuthHandler(authService *services.AuthService) *AuthHandler {
	return &AuthHandler{authService: authService}
}

func (h *AuthHandler) RegisterAdmin(c *gin.Context) {
	var input services.RegisterAdminInput
	if err := c.ShouldBindJSON(&input); err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "Data registrasi admin tidak valid", "VALIDATION_ERROR")
		return
	}

	user, err := h.authService.RegisterAdmin(input)
	if err != nil {
		switch err.Error() {
		case "INVALID_INVITE_CODE":
			utils.ErrorJSON(c, http.StatusForbidden, "Kode undangan admin tidak valid", "INVALID_INVITE_CODE")
		case "DUPLICATE_USER":
			utils.ErrorJSON(c, http.StatusConflict, "Email atau nomor telepon sudah terdaftar", "DUPLICATE_USER")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal mendaftarkan akun admin", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusCreated, "Akun admin berhasil didaftarkan", user)
}

func (h *AuthHandler) Login(c *gin.Context) {
	var input services.LoginInput
	if err := c.ShouldBindJSON(&input); err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "Email dan password wajib diisi", "VALIDATION_ERROR")
		return
	}

	res, err := h.authService.Login(input)
	if err != nil {
		switch err.Error() {
		case "INVALID_CREDENTIALS":
			utils.ErrorJSON(c, http.StatusUnauthorized, "Email atau password salah", "INVALID_CREDENTIALS")
		case "ACCOUNT_INACTIVE":
			utils.ErrorJSON(c, http.StatusForbidden, "Akun sedang dinonaktifkan", "ACCOUNT_INACTIVE")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Terjadi kesalahan saat login", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Login berhasil", res)
}

func (h *AuthHandler) Me(c *gin.Context) {
	userIDVal, exists := c.Get("user_id")
	if !exists {
		utils.ErrorJSON(c, http.StatusUnauthorized, "Tidak terautentikasi", "UNAUTHORIZED")
		return
	}

	userID, ok := userIDVal.(uuid.UUID)
	if !ok {
		utils.ErrorJSON(c, http.StatusUnauthorized, "ID pengguna tidak valid", "INVALID_USER_ID")
		return
	}

	user, err := h.authService.GetMe(userID)
	if err != nil {
		utils.ErrorJSON(c, http.StatusNotFound, "Pengguna tidak ditemukan", "NOT_FOUND")
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Profil pengguna berhasil diambil", user)
}

func (h *AuthHandler) RegisterBarber(c *gin.Context) {
	var input services.RegisterBarberInput
	if err := c.ShouldBindJSON(&input); err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "Data registrasi kapster tidak valid", "VALIDATION_ERROR")
		return
	}

	barber, err := h.authService.RegisterBarber(input)
	if err != nil {
		switch err.Error() {
		case "INVALID_INVITE_CODE":
			utils.ErrorJSON(c, http.StatusForbidden, "Kode undangan kapster tidak valid", "INVALID_INVITE_CODE")
		case "DUPLICATE_USER":
			utils.ErrorJSON(c, http.StatusConflict, "Email atau nomor telepon sudah terdaftar", "DUPLICATE_USER")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal mendaftarkan akun kapster", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusCreated, "Akun kapster berhasil didaftarkan", barber)
}