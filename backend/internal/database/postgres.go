package database

import (
	"fmt"
	"log"
	"os"

	"bercukur-api/internal/models"

	"golang.org/x/crypto/bcrypt"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

func ConnectAndMigrate() *gorm.DB {
	dsn := fmt.Sprintf(
		"host=%s user=%s password=%s dbname=%s port=%s sslmode=%s TimeZone=Asia/Jakarta",
		os.Getenv("DB_HOST"),
		os.Getenv("DB_USER"),
		os.Getenv("DB_PASSWORD"),
		os.Getenv("DB_NAME"),
		os.Getenv("DB_PORT"),
		os.Getenv("DB_SSLMODE"),
	)

	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{})
	if err != nil {
		log.Fatalf("Gagal terhubung ke PostgreSQL: %v", err)
	}

	if err := db.AutoMigrate(
		&models.User{},
		&models.Barber{},
		&models.Service{},
		&models.Booking{},
		&models.BarberEarning{},
		&models.OwnerFinanceAuth{},
		&models.ManualCommission{},
		&models.OperationalExpense{},
	); err != nil {
		log.Fatalf("Gagal migrasi database: %v", err)
	}

	db.Exec(`
		CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_confirmed_slot
		ON bookings (barber_id, booking_date, booking_time)
		WHERE status IN ('confirmed', 'in_progress');
	`)

	seedOwner(db)
	return db
}

func seedOwner(db *gorm.DB) {
	email := os.Getenv("OWNER_EMAIL")
	if email == "" {
		return
	}

	var count int64
	db.Model(&models.User{}).Where("role = ?", "owner").Count(&count)
	if count > 0 {
		return
	}

	hashed, _ := bcrypt.GenerateFromPassword([]byte(os.Getenv("OWNER_PASSWORD")), bcrypt.DefaultCost)
	owner := models.User{
		FullName:     os.Getenv("OWNER_NAME"),
		Email:        email,
		Phone:        os.Getenv("OWNER_PHONE"),
		PasswordHash: string(hashed),
		Role:         "owner",
		IsActive:     true,
	}
	if err := db.Create(&owner).Error; err == nil {
		log.Printf("Akun default owner berhasil dibuat: %s", email)
	}
}