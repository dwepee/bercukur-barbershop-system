package main

import (
	"log"
	"os"
	"strings"

	"bercukur-api/internal/database"
	"bercukur-api/internal/handlers"
	"bercukur-api/internal/routes"
	"bercukur-api/internal/services"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	"github.com/joho/godotenv"
)

func main() {
	if err := godotenv.Load(); err != nil {
		_ = godotenv.Load("backend/.env")
	}

	if os.Getenv("ADMIN_INVITE_CODE") == "" {
		log.Println("[WARN] ADMIN_INVITE_CODE is empty")
	}
	if os.Getenv("BARBER_INVITE_CODE") == "" {
		log.Println("[WARN] BARBER_INVITE_CODE is empty")
	}

	db := database.ConnectAndMigrate()

	authService := services.NewAuthService(db)
	masterService := services.NewMasterService(db)
	bookingService := services.NewBookingService(db)
	earningService := services.NewEarningService(db)
	financeAuthService := services.NewFinanceAuthService(db)
	manualCommissionService := services.NewManualCommissionService(db)
	expenseService := services.NewExpenseService(db)
	financeReportService := services.NewFinanceReportService(db)

	authHandler := handlers.NewAuthHandler(authService)
	masterHandler := handlers.NewMasterHandler(masterService)
	bookingHandler := handlers.NewBookingHandler(bookingService)
	earningHandler := handlers.NewEarningHandler(earningService)
	financeAuthHandler := handlers.NewFinanceAuthHandler(financeAuthService)
	manualCommissionHandler := handlers.NewManualCommissionHandler(manualCommissionService)
	expenseHandler := handlers.NewExpenseHandler(expenseService)
	financeReportHandler := handlers.NewFinanceReportHandler(financeReportService)

	r := gin.Default()
	allowedOrigins := []string{
		"http://localhost:5173",
		"http://localhost:5174",
		"http://localhost:4173",
		"http://127.0.0.1:5173",
		"http://127.0.0.1:4173",
	}
	if extraOrigins := strings.TrimSpace(os.Getenv("CORS_ALLOWED_ORIGINS")); extraOrigins != "" {
		for _, origin := range strings.Split(extraOrigins, ",") {
			if trimmed := strings.TrimSpace(origin); trimmed != "" {
				allowedOrigins = append(allowedOrigins, trimmed)
			}
		}
	}
	r.Use(cors.New(cors.Config{
		AllowOrigins:     allowedOrigins,
		AllowMethods:     []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowHeaders:     []string{"Origin", "Content-Type", "Authorization", "X-Finance-Token"},
		AllowCredentials: true,
	}))

	uploadStaticDir := "./uploads"
	if _, err := os.Stat(uploadStaticDir); os.IsNotExist(err) {
		if _, errBackend := os.Stat("backend/uploads"); errBackend == nil {
			uploadStaticDir = "backend/uploads"
		}
	}
	r.Static("/uploads", uploadStaticDir)
	routes.RegisterRoutes(
		r,
		authHandler,
		masterHandler,
		bookingHandler,
		earningHandler,
		financeAuthHandler,
		manualCommissionHandler,
		expenseHandler,
		financeReportHandler,
	)

	port := os.Getenv("APP_PORT")
	if port == "" {
		port = os.Getenv("PORT")
	}
	if port == "" {
		port = "8080"
	}

	log.Printf("bercukur-api running on :%s", port)
	if err := r.Run(":" + port); err != nil {
		log.Fatalf("Failed to start server: %v", err)
	}
}