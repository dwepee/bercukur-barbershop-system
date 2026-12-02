package routes

import (
	"net/http"

	"bercukur-api/internal/handlers"
	"bercukur-api/internal/middlewares"
	"bercukur-api/internal/utils"

	"github.com/gin-gonic/gin"
)

func RegisterRoutes(
	r *gin.Engine,
	authHandler *handlers.AuthHandler,
	masterHandler *handlers.MasterHandler,
	bookingHandler *handlers.BookingHandler,
	earningHandler *handlers.EarningHandler,
	financeAuthHandler *handlers.FinanceAuthHandler,
	manualCommissionHandler *handlers.ManualCommissionHandler,
	expenseHandler *handlers.ExpenseHandler,
	financeReportHandler *handlers.FinanceReportHandler,
) {
	v1 := r.Group("/api/v1")

	v1.GET("/health", func(c *gin.Context) {
		utils.SuccessJSON(c, http.StatusOK, "Server sehat", gin.H{
			"service": "bercukur-api",
			"status":  "healthy",
		})
	})

	// Public endpoints
	v1.GET("/services", masterHandler.ListServices)
	v1.GET("/barbers", masterHandler.ListBarbers)
	v1.GET("/barbers/:id/schedule", bookingHandler.GetBarberSchedule)

	v1.POST("/bookings", bookingHandler.CreateBooking)
	v1.GET("/bookings/track", bookingHandler.TrackBooking)
	v1.POST("/bookings/:id/dp-proof", bookingHandler.UploadDPProof)

	// Auth endpoints
	authGroup := v1.Group("/auth")
	{
		authGroup.POST("/register-admin", authHandler.RegisterAdmin)
		authGroup.POST("/register-barber", authHandler.RegisterBarber)
		authGroup.POST("/login", authHandler.Login)
		authGroup.GET("/me", middlewares.AuthMiddleware(), authHandler.Me)
	}

	// Authenticated booking execution (owner, admin, barber)
	bookingExecGroup := v1.Group("/bookings")
	bookingExecGroup.Use(middlewares.AuthMiddleware(), middlewares.RequireRoles("owner", "admin", "barber"))
	{
		bookingExecGroup.PATCH("/:id/start", earningHandler.StartBooking)
		bookingExecGroup.PATCH("/:id/complete", earningHandler.CompleteBooking)
	}

	// Barber own queue & earnings
	barberGroup := v1.Group("/barber")
	barberGroup.Use(middlewares.AuthMiddleware(), middlewares.RequireRoles("barber"))
	{
		barberGroup.GET("/bookings", bookingHandler.ListBarberQueue)
		barberGroup.GET("/earnings", earningHandler.MyEarnings)
	}

	// Admin & Owner endpoints
	adminGroup := v1.Group("/admin")
	adminGroup.Use(middlewares.AuthMiddleware(), middlewares.RequireRoles("owner", "admin"))
	{
		adminGroup.POST("/services", masterHandler.CreateService)
		adminGroup.PUT("/services/:id", masterHandler.UpdateService)
		adminGroup.DELETE("/services/:id", masterHandler.DeleteService)

		adminGroup.POST("/barbers", masterHandler.CreateBarber)
		adminGroup.PATCH("/barbers/:id/status", masterHandler.UpdateBarberStatus)

		adminGroup.GET("/bookings", bookingHandler.ListTimeline)
		adminGroup.PATCH("/bookings/:id/approve", bookingHandler.ApproveBooking)
		adminGroup.PATCH("/bookings/:id/reschedule", bookingHandler.RescheduleBooking)
		adminGroup.PATCH("/bookings/:id/reject", bookingHandler.RejectBooking)
		adminGroup.PATCH("/bookings/:id/verify-dp", bookingHandler.VerifyDP)

		adminGroup.GET("/earnings", earningHandler.AdminEarnings)
	}

	// Owner finance auth endpoints (JWT login owner required)
	ownerFinanceAuthGroup := v1.Group("/owner/finance/auth")
	ownerFinanceAuthGroup.Use(middlewares.AuthMiddleware(), middlewares.RequireRoles("owner"))
	{
		ownerFinanceAuthGroup.GET("/status", financeAuthHandler.Status)
		ownerFinanceAuthGroup.POST("/setup", financeAuthHandler.SetupPassword)
		ownerFinanceAuthGroup.POST("/verify", financeAuthHandler.VerifyPassword)
		ownerFinanceAuthGroup.PUT("/password", financeAuthHandler.ChangePassword)
	}

	// Owner protected finance endpoints (JWT login owner + finance-token required)
	ownerFinanceGroup := v1.Group("/owner/finance")
	ownerFinanceGroup.Use(
		middlewares.AuthMiddleware(),
		middlewares.RequireRoles("owner"),
		middlewares.FinanceAuthMiddleware(),
	)
	{
		ownerFinanceGroup.POST("/commissions", manualCommissionHandler.Create)
		ownerFinanceGroup.GET("/commissions", manualCommissionHandler.List)

		ownerFinanceGroup.POST("/expenses", expenseHandler.Create)
		ownerFinanceGroup.GET("/expenses", expenseHandler.List)
		ownerFinanceGroup.PUT("/expenses/:id", expenseHandler.Update)
		ownerFinanceGroup.DELETE("/expenses/:id", expenseHandler.Delete)

		ownerFinanceGroup.GET("/reports/monthly", financeReportHandler.MonthlyReport)
	}
}