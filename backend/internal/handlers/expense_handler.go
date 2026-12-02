package handlers

import (
	"net/http"

	"bercukur-api/internal/services"
	"bercukur-api/internal/utils"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type ExpenseHandler struct {
	expenseService *services.ExpenseService
}

func NewExpenseHandler(expenseService *services.ExpenseService) *ExpenseHandler {
	return &ExpenseHandler{expenseService: expenseService}
}

func (h *ExpenseHandler) Create(c *gin.Context) {
	ownerID, ok := extractOwnerID(c)
	if !ok {
		return
	}

	var input services.CreateExpenseInput
	if err := c.ShouldBindJSON(&input); err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "Data pengeluaran operasional tidak valid", "VALIDATION_ERROR")
		return
	}

	record, err := h.expenseService.Create(ownerID, input)
	if err != nil {
		switch err.Error() {
		case "INVALID_DATE":
			utils.ErrorJSON(c, http.StatusBadRequest, "Format expense_date harus YYYY-MM-DD", "INVALID_DATE")
		case "INVALID_AMOUNT", "VALIDATION_ERROR":
			utils.ErrorJSON(c, http.StatusBadRequest, "Parameter pengeluaran tidak valid", "VALIDATION_ERROR")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal mencatat pengeluaran operasional", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusCreated, "Pengeluaran operasional berhasil dicatat", record)
}

func (h *ExpenseHandler) List(c *gin.Context) {
	if _, ok := extractOwnerID(c); !ok {
		return
	}

	month := c.Query("month")
	category := c.Query("category")

	res, err := h.expenseService.ListByMonth(month, category)
	if err != nil {
		switch err.Error() {
		case "INVALID_MONTH":
			utils.ErrorJSON(c, http.StatusBadRequest, "Format bulan harus YYYY-MM", "INVALID_MONTH")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal memuat daftar pengeluaran operasional", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Daftar pengeluaran operasional berhasil dimuat", res)
}

func (h *ExpenseHandler) Update(c *gin.Context) {
	if _, ok := extractOwnerID(c); !ok {
		return
	}

	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "ID pengeluaran tidak valid", "INVALID_ID")
		return
	}

	var input services.UpdateExpenseInput
	if err := c.ShouldBindJSON(&input); err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "Data pembaruan pengeluaran tidak valid", "VALIDATION_ERROR")
		return
	}

	record, err := h.expenseService.Update(id, input)
	if err != nil {
		switch err.Error() {
		case "EXPENSE_NOT_FOUND":
			utils.ErrorJSON(c, http.StatusNotFound, "Pengeluaran operasional tidak ditemukan", "EXPENSE_NOT_FOUND")
		case "INVALID_DATE":
			utils.ErrorJSON(c, http.StatusBadRequest, "Format expense_date harus YYYY-MM-DD", "INVALID_DATE")
		case "INVALID_AMOUNT", "VALIDATION_ERROR", "INVALID_ID":
			utils.ErrorJSON(c, http.StatusBadRequest, "Parameter pengeluaran tidak valid", "VALIDATION_ERROR")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal memperbarui pengeluaran operasional", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Pengeluaran operasional berhasil diperbarui", record)
}

func (h *ExpenseHandler) Delete(c *gin.Context) {
	if _, ok := extractOwnerID(c); !ok {
		return
	}

	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		utils.ErrorJSON(c, http.StatusBadRequest, "ID pengeluaran tidak valid", "INVALID_ID")
		return
	}

	if err := h.expenseService.Delete(id); err != nil {
		switch err.Error() {
		case "EXPENSE_NOT_FOUND":
			utils.ErrorJSON(c, http.StatusNotFound, "Pengeluaran operasional tidak ditemukan", "EXPENSE_NOT_FOUND")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal menghapus pengeluaran operasional", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Pengeluaran operasional berhasil dihapus", nil)
}