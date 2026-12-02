package handlers

import (
	"net/http"

	"bercukur-api/internal/services"
	"bercukur-api/internal/utils"

	"github.com/gin-gonic/gin"
)

type FinanceReportHandler struct {
	reportService *services.FinanceReportService
}

func NewFinanceReportHandler(reportService *services.FinanceReportService) *FinanceReportHandler {
	return &FinanceReportHandler{reportService: reportService}
}

func (h *FinanceReportHandler) MonthlyReport(c *gin.Context) {
	if _, ok := extractOwnerID(c); !ok {
		return
	}

	month := c.Query("month")
	report, err := h.reportService.GetMonthlyReport(month)
	if err != nil {
		switch err.Error() {
		case "INVALID_MONTH":
			utils.ErrorJSON(c, http.StatusBadRequest, "Format bulan harus YYYY-MM", "INVALID_MONTH")
		default:
			utils.ErrorJSON(c, http.StatusInternalServerError, "Gagal menyusun laporan keuangan bulanan", "INTERNAL_ERROR")
		}
		return
	}

	utils.SuccessJSON(c, http.StatusOK, "Laporan keuangan bulanan berhasil dimuat", report)
}