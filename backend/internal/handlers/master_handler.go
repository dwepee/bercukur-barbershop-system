package handlers

import (
	"net/http"

	"bercukur-api/internal/services"
	"bercukur-api/internal/utils"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type MasterHandler struct {
	masterService *services.MasterService
}

func NewMasterHandler(masterService *services.MasterService) *MasterHandler {
	return &MasterHandler{masterService: masterService}
}

func (h *MasterHandler) ListServices(c *gin.Context) {
	data, err := h.masterService.ListActiveServices()
	if err != nil {
		utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal mengambil daftar layanan", "INTERNAL_ERROR")
		return
	}
	utils.SuccessJSON(c, http.StatusOK, "Daftar layanan berhasil diambil", data)
}

func (h *MasterHandler) CreateService(c *gin.Context) {
	var input services.CreateServiceInput
	if err := c.ShouldBindJSON(&input); err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "Data layanan tidak valid", "VALIDATION_ERROR")
		return
	}
	data, err := h.masterService.CreateService(input)
	if err != nil {
		utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal menambah layanan", "INTERNAL_ERROR")
		return
	}
	utils.SuccessJSON(c, http.StatusCreated, "Layanan berhasil ditambahkan", data)
}

func (h *MasterHandler) UpdateService(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "ID layanan tidak valid", "INVALID_ID")
		return
	}

	var input services.UpdateServiceInput
	if err := c.ShouldBindJSON(&input); err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "Data pembaruan layanan tidak valid", "VALIDATION_ERROR")
		return
	}

	data, err := h.masterService.UpdateService(id, input)
	if err != nil {
		if err.Error() == "SERVICE_NOT_FOUND" {
			utils.ErrorJSON(c, http.StatusNotFound, "Layanan tidak ditemukan", "SERVICE_NOT_FOUND")
			return
		}
		utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal memperbarui layanan", "INTERNAL_ERROR")
		return
	}
	utils.SuccessJSON(c, http.StatusOK, "Layanan berhasil diperbarui", data)
}

func (h *MasterHandler) DeleteService(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "ID layanan tidak valid", "INVALID_ID")
		return
	}

	if err := h.masterService.DeactivateService(id); err != nil {
		if err.Error() == "SERVICE_NOT_FOUND" {
			utils.ErrorJSON(c, http.StatusNotFound, "Layanan tidak ditemukan", "SERVICE_NOT_FOUND")
			return
		}
		utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal menonaktifkan layanan", "INTERNAL_ERROR")
		return
	}
	utils.SuccessJSON(c, http.StatusOK, "Layanan berhasil dinonaktifkan", nil)
}

func (h *MasterHandler) ListBarbers(c *gin.Context) {
	data, err := h.masterService.ListBarbers()
	if err != nil {
		utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal mengambil daftar kapster", "INTERNAL_ERROR")
		return
	}
	utils.SuccessJSON(c, http.StatusOK, "Daftar kapster berhasil diambil", data)
}

func (h *MasterHandler) CreateBarber(c *gin.Context) {
	var input services.CreateBarberInput
	if err := c.ShouldBindJSON(&input); err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "Data kapster tidak valid", "VALIDATION_ERROR")
		return
	}

	data, err := h.masterService.CreateBarber(input)
	if err != nil {
		if err.Error() == "DUPLICATE_USER" {
			utils.ErrorJSON(c, http.StatusConflict, "Email atau nomor telepon kapster sudah terdaftar", "DUPLICATE_USER")
			return
		}
		utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal mendaftarkan kapster", "INTERNAL_ERROR")
		return
	}
	utils.SuccessJSON(c, http.StatusCreated, "Kapster berhasil didaftarkan", data)
}

func (h *MasterHandler) UpdateBarberStatus(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "ID kapster tidak valid", "INVALID_ID")
		return
	}

	var input services.UpdateBarberStatusInput
	if err := c.ShouldBindJSON(&input); err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "Status kapster harus ready, busy, atau off", "VALIDATION_ERROR")
		return
	}

	data, err := h.masterService.UpdateBarberStatus(id, input)
	if err != nil {
		if err.Error() == "BARBER_NOT_FOUND" {
			utils.ErrorJSON(c, http.StatusNotFound, "Kapster tidak ditemukan", "BARBER_NOT_FOUND")
			return
		}
		utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal memperbarui status kapster", "INTERNAL_ERROR")
		return
	}
	utils.SuccessJSON(c, http.StatusOK, "Status kapster berhasil diperbarui", data)
}